const { detectFile, ANALYSABLE_LANGUAGES } = require("../parsers/languageDetector");

describe("language detection", () => {
  test.each([
    ["src/app.js", "JavaScript"], ["src/App.jsx", "JavaScript"], ["lib/x.mjs", "JavaScript"],
    ["src/app.ts", "TypeScript"], ["src/App.tsx", "TypeScript"],
    ["main.py", "Python"], ["Main.java", "Java"], ["a.c", "C"], ["a.h", "C"], ["a.cpp", "C++"], ["a.hpp", "C++"],
    ["main.go", "Go"], ["index.php", "PHP"], ["app.rb", "Ruby"], ["Program.cs", "C#"],
  ])("%s is %s", (file, language) => {
    expect(detectFile(file).language).toBe(language);
    expect(detectFile(file).kind).toBe("source");
  });

  test("only JavaScript and TypeScript are analysable today", () => {
    expect([...ANALYSABLE_LANGUAGES].sort()).toEqual(["JavaScript", "TypeScript"]);
    expect(detectFile("a.js").analysable).toBe(true);
    expect(detectFile("a.ts").analysable).toBe(true);
    expect(detectFile("a.py").analysable).toBe(false);
    expect(detectFile("a.json").analysable).toBe(false);
    expect(detectFile("vite.config.js")).toMatchObject({ kind: "config", analysable: true }); // config written in JavaScript is still code
    expect(detectFile("package.json").analysable).toBe(false);
  });

  test("classifies configuration, documentation and assets", () => {
    expect(detectFile("package.json")).toMatchObject({ kind: "config", language: "JSON" });
    expect(detectFile("Dockerfile")).toMatchObject({ kind: "config", language: "Dockerfile" });
    expect(detectFile("vite.config.js").kind).toBe("config");
    expect(detectFile("README.md")).toMatchObject({ kind: "docs", language: "Markdown" });
    expect(detectFile("LICENSE")).toMatchObject({ kind: "docs" });
    expect(detectFile("logo.png")).toMatchObject({ kind: "asset", binaryByExt: true });
    expect(detectFile("icon.svg")).toMatchObject({ kind: "asset", binaryByExt: false });
    expect(detectFile("weird.xyz")).toMatchObject({ kind: "other", language: null });
  });

  test("is case-insensitive about extensions", () => {
    expect(detectFile("SRC/APP.JS").language).toBe("JavaScript");
  });

  test.each([".env", ".env.local", ".env.production", "certs/server.pem", "keys/id_rsa", "deploy.key", ".npmrc", "config/credentials.json", "service-account.json"])(
    "%s is treated as sensitive", (file) => expect(detectFile(file).sensitive).toBe(true)
  );

  test.each([".env.example", ".env.sample", "src/keyboard.js", "docs/secrets-policy.md", "monkey.js"])("%s is not sensitive", (file) =>
    expect(detectFile(file).sensitive).toBe(false)
  );
});
