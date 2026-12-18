// craco.config.js — only adds the "@" -> "src" import alias on top of Create React App.
const path = require("path");

module.exports = {
  webpack: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
};
