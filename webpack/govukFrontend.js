const path = require('path');

const CopyWebpackPlugin = require('copy-webpack-plugin');

const root = path.resolve(require.resolve('govuk-frontend/package.json'), '..', 'dist', 'govuk');
const assets = path.resolve(root, 'assets');
const appleTouchIcon = path.join(assets, 'images', 'govuk-icon-180.png');

const copyGovukTemplateAssets = new CopyWebpackPlugin({
  patterns: [
    { from: assets, to: 'assets' },
    { from: appleTouchIcon, to: 'apple-touch-icon.png' },
    { from: appleTouchIcon, to: 'apple-touch-icon-precomposed.png' },
  ],
});

module.exports = {
  plugins: [copyGovukTemplateAssets],
};
