/**
 * An in-memory stand-in for a Mongoose model. Queries and updates are evaluated by `mingo`, a real
 * implementation of MongoDB's query and update operators, so filters like $or, $lte, $ne and $set
 * behave as they do in MongoDB. Unique and partial-unique indexes can be simulated.
 */
const { Query } = require("mingo");
const { update } = require("mingo/updater");

let counter = 0;
const newId = () => `64c${String(++counter).padStart(21, "0")}`;
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v), (k, x) => (typeof x === "string" && /^\d{4}-\d\d-\d\dT/.test(x) ? new Date(x) : x)));

function createCollection({ defaults = () => ({}), unique = [], partialUnique = null } = {}) {
  const docs = [];

  const wrap = (data) => {
    Object.defineProperties(data, {
      toObject: { enumerable: false, value() { return clone({ ...this }); } },
      save: { enumerable: false, value: async function save() { data.updatedAt = new Date(); const i = docs.findIndex((d) => d._id === data._id); if (i >= 0) docs[i] = data; } },
      deleteOne: { enumerable: false, value: async function del() { const i = docs.findIndex((d) => d._id === data._id); if (i >= 0) docs.splice(i, 1); } },
    });
    return data;
  };

  const matches = (filter) => { const q = new Query(filter || {}); return (d) => q.test(d); };
  const sortBy = (rows, spec) => {
    if (!spec) return rows;
    const keys = Object.entries(spec);
    return [...rows].sort((a, b) => {
      for (const [key, dir] of keys) {
        const av = key.split(".").reduce((o, k) => o?.[k], a);
        const bv = key.split(".").reduce((o, k) => o?.[k], b);
        if (av !== bv) return (av > bv ? 1 : -1) * (dir < 0 ? -1 : 1);
      }
      return 0;
    });
  };
  const dup = () => Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
  const checkUnique = (doc, ignoreId) => {
    for (const keys of unique) {
      if (docs.some((d) => d._id !== ignoreId && keys.every((k) => String(d[k]).toLowerCase() === String(doc[k]).toLowerCase()))) throw dup();
    }
    if (partialUnique && Object.entries(partialUnique.when).every(([k, v]) => doc[k] === v)) {
      if (docs.some((d) => d._id !== ignoreId && String(d[partialUnique.field]) === String(doc[partialUnique.field]) && Object.entries(partialUnique.when).every(([k, v]) => d[k] === v))) throw dup();
    }
  };
  const build = (data) => {
    const now = new Date();
    return wrap({ _id: newId(), createdAt: now, updatedAt: now, ...clone(defaults()), ...data });
  };
  const query = (rows) => {
    let result = rows;
    const chain = {
      sort(spec) { result = sortBy(result, spec); return chain; },
      skip(n) { result = result.slice(n); return chain; },
      limit(n) { result = result.slice(0, n); return chain; },
      select() { return chain; },
      lean() { result = result.map((d) => d.toObject()); return chain; },
      then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
    };
    return chain;
  };
  const one = (rows) => {
    const chain = query(rows);
    const base = chain.then.bind(chain);
    chain.then = (resolve, reject) => base((r) => r[0] || null).then(resolve, reject);
    return chain;
  };

  const model = {
    __docs: docs,
    __reset() { docs.length = 0; },
    __seed(data) { const d = build(data); docs.push(d); return d; },

    find: (filter) => query(docs.filter(matches(filter))),
    findOne: (filter) => one(docs.filter(matches(filter))),
    findById: (id) => one(docs.filter((d) => d._id === id)),
    countDocuments: async (filter) => docs.filter(matches(filter)).length,

    async create(data) { const d = build(data); checkUnique(d); docs.push(d); return d; },
    async insertMany(rows) { return Promise.all(rows.map((r) => model.create(r))); },

    async updateOne(filter, upd) {
      const d = docs.find(matches(filter));
      if (!d) return { matchedCount: 0, modifiedCount: 0 };
      update(d, upd);
      return { matchedCount: 1, modifiedCount: 1 };
    },
    async updateMany(filter, upd) {
      const hit = docs.filter(matches(filter));
      hit.forEach((d) => update(d, upd));
      return { matchedCount: hit.length, modifiedCount: hit.length };
    },
    findOneAndUpdate(filter, upd, opts = {}) {
      return (async () => {
        let d = sortBy(docs.filter(matches(filter)), opts.sort)[0];
        if (!d && opts.upsert) {
          const seed = Object.fromEntries(Object.entries(filter).filter(([, v]) => typeof v !== "object" || v === null || v instanceof Date));
          d = build(seed);
          docs.push(d);
        }
        if (!d) return null;
        update(d, upd);
        return d;
      })();
    },
    async deleteOne(filter) { const i = docs.findIndex(matches(filter)); if (i >= 0) docs.splice(i, 1); return { deletedCount: i >= 0 ? 1 : 0 }; },
    async deleteMany(filter) {
      const hit = docs.filter(matches(filter));
      hit.forEach((d) => docs.splice(docs.indexOf(d), 1));
      return { deletedCount: hit.length };
    },
  };
  return model;
}

module.exports = { createCollection };
