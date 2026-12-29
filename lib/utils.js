"use strict";

exports.removeLeadingAndTrailingHTTPWhitespace = (string) => {
  return exports.removeTrailingHTTPWhitespace(string.replace(/^[ \t\n\r]+/v, ""));
};

exports.removeTrailingHTTPWhitespace = (string) => {
  let end = string.length;
  while (end > 0 && exports.isHTTPWhitespaceChar(string[end - 1])) {
    --end;
  }
  return string.substring(0, end);
};

exports.isHTTPWhitespaceChar = (char) => {
  return char === " " || char === "\t" || char === "\n" || char === "\r";
};

exports.solelyContainsHTTPTokenCodePoints = (string) => {
  // On Node.js 26, `v` takes about 45% longer to validate a 25-character ASCII token.
  // eslint-disable-next-line require-unicode-regexp
  return /^[-!#$%&'*+.^_`|~A-Za-z0-9]*$/u.test(string);
};

exports.soleyContainsHTTPQuotedStringTokenCodePoints = (string) => {
  // On Node.js 26, `v` nearly doubles the cost of setting a 256-character MIME parameter.
  // eslint-disable-next-line require-unicode-regexp
  return /^[\t\u0020-\u007E\u0080-\u00FF]*$/u.test(string);
};

exports.asciiLowercase = (string) => {
  return string.replace(/[A-Z]/gv, (l) => l.toLowerCase());
};

// This variant only implements it with the extract-value flag set.
exports.collectAnHTTPQuotedString = (input, position) => {
  let value = "";

  position++;

  while (true) {
    while (position < input.length && input[position] !== '"' && input[position] !== "\\") {
      value += input[position];
      ++position;
    }

    if (position >= input.length) {
      break;
    }

    const quoteOrBackslash = input[position];
    ++position;

    if (quoteOrBackslash === "\\") {
      if (position >= input.length) {
        value += "\\";
        break;
      }

      value += input[position];
      ++position;
    } else {
      break;
    }
  }

  return [value, position];
};
