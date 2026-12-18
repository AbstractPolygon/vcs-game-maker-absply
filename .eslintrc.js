module.exports = {
  'env': {
    'browser': true,
    'es6': true,
  },
  'extends': [
    'plugin:vue/essential',
    'google',
  ],
  'globals': {
    'Atomics': 'readonly',
    'SharedArrayBuffer': 'readonly',
  },
  'parser': 'vue-eslint-parser',
  'parserOptions': {
    'parser': 'babel-eslint',
    'ecmaVersion': 2018,
    'sourceType': 'module',
  },
  'plugins': [
    'vue',
  ],
  'rules': {
    'linebreak-style': 0,
    'max-len': 'off',
    // A key twice in one object (a component's watch list too) keeps only the last: a second toggledTool watcher in PixelEditor.vue took the
    // place of the first, and other canvases kept their old tool.
    'no-dupe-keys': 'error',
  },
};
