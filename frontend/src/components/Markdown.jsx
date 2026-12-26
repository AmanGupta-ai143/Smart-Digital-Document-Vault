import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Renders generated documentation. Raw HTML in the text is never rendered (react-markdown ignores it by
 * default), unsafe link addresses such as javascript: are removed, and images are never loaded, so the text cannot run or fetch anything.
 */
const components = {
  h1: (p) => <h1 className="font-serif text-2xl text-slate-900 dark:text-slate-100 mt-2 mb-3" {...strip(p)} />,
  h2: (p) => <h2 className="font-serif text-xl text-slate-900 dark:text-slate-100 mt-6 mb-2" {...strip(p)} />,
  h3: (p) => <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-5 mb-1.5" {...strip(p)} />,
  p: (p) => <p className="text-sm leading-6 text-slate-700 dark:text-slate-300 my-2" {...strip(p)} />,
  ul: (p) => <ul className="list-disc pl-5 text-sm leading-6 text-slate-700 dark:text-slate-300 my-2 space-y-0.5" {...strip(p)} />,
  ol: (p) => <ol className="list-decimal pl-5 text-sm leading-6 text-slate-700 dark:text-slate-300 my-2 space-y-1" {...strip(p)} />,
  blockquote: (p) => <blockquote className="border-l-4 border-teal-200 dark:border-teal-800 pl-3 text-sm text-slate-500 dark:text-slate-400 my-3" {...strip(p)} />,
  table: (p) => <div className="overflow-x-auto my-3"><table className="w-full text-sm border-collapse" {...strip(p)} /></div>,
  th: (p) => <th className="text-left text-xs uppercase tracking-wide text-slate-400 border-b border-slate-200 dark:border-slate-700 py-1.5 pr-3 font-medium" {...strip(p)} />,
  td: (p) => <td className="border-b border-slate-100 dark:border-slate-800 py-1.5 pr-3 align-top text-slate-700 dark:text-slate-300" {...strip(p)} />,
  pre: (p) => <pre className="bg-slate-900 text-slate-100 text-xs rounded-lg p-3 my-3 overflow-x-auto" {...strip(p)} />,
  code: ({ className, children }) => (className ? <code className={className}>{children}</code> : <code className="font-mono text-[0.8em] bg-slate-100 dark:bg-slate-800 rounded px-1 py-0.5 break-words">{children}</code>),
  // Images could load a remote file the moment the document is opened, so only their description is shown.
  img: ({ alt }) => <span className="text-slate-400">{alt}</span>,
  a: ({ href, children }) => (/^https?:\/\//i.test(href || "") ? <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-teal-700 dark:text-teal-400 underline">{children}</a> : <span>{children}</span>),
};

function strip({ node, ...rest }) {
  return rest;
}

export default function Markdown({ children }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>{children}</ReactMarkdown>;
}
