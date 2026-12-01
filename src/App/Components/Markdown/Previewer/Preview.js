import React from "react";
import Markdown from "react-remarkable";
import hljs from "highlight.js";
import "highlight.js/styles/github-gist.css";
const highlight = (str, lang) => {
  if (lang && hljs.getLanguage(lang)) {
    try {
      return hljs.highlight(lang, str).value;
    } catch (err) {
      console.error(err);
    }
  }

  try {
    return hljs.highlightAuto(str).value;
  } catch (err) {
    console.error(err);
  }

  return "";
};

// Raw HTML passthrough is intentionally disabled: `source` can contain
// user-controlled markdown (uploaded files / editor content), and enabling
// `html` would let embedded <script>/event-handler markup execute (CWE-79).
const markdownOptions = {
  highlight,
  html: false,
  linkify: true,
};

export default ({ source, children }) => {
  return (
      <Markdown
        source={source}
        options={markdownOptions}
      >
        {children}
      </Markdown>
  );
};
