// React Native colours the phone's button bar once, at the start. Here it follows the app when the driver changes between light and dark.
const { withMainActivity } = require('expo/config-plugins');

const CODE = `
  /** Dark app, dark button bar: see plugins/bars.js */
  override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
    super.onConfigurationChanged(newConfig)
    val night = newConfig.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK == android.content.res.Configuration.UI_MODE_NIGHT_YES
    androidx.core.view.WindowInsetsControllerCompat(window, window.decorView).isAppearanceLightNavigationBars = !night
  }
`;

module.exports = (config) => withMainActivity(config, (c) => {
  const s = c.modResults.contents;
  if (!s.includes('plugins/bars.js')) c.modResults.contents = s.replace(/(class MainActivity : ReactActivity\(\) \{\n)/, `$1${CODE}`);
  if (!c.modResults.contents.includes('plugins/bars.js')) throw new Error('plugins/bars.js: MainActivity looks different now');
  return c;
});
