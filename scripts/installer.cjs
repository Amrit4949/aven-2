/* npm run installer: makes installer/Aven-Setup-<version>.exe, on Windows, Linux or a Mac.
   Away from Windows the builder would start Wine only to read the uninstaller out of the
   finished installer; reading it out directly gives the same file without Wine. */
if (process.platform !== 'win32') require('app-builder-lib/out/util/macosVersion').isMacOsCatalina = () => true;

// The name as it is shown: of the shortcuts, the list of installed programs, and About. It is `productName` of
// package.json, and the only line a new name needs. AVEN_NAME makes an installer of another name, beside, for the
// test of that change (test/app/installed.mjs). The program's file, its folders and the library keep "Aven 2" and
// "aven-library" whatever the name: shortcuts, "Start with Windows" and "Open with" point at them.
const made = require('../package.json');
const name = process.env.AVEN_NAME || made.productName;

require('electron-builder')
  .build({
    win: ['nsis'],
    x64: true,
    publish: 'never',
    config: {
      appId: 'app.aven.library',
      productName: name,
      extraMetadata: { productName: name },
      electronVersion: require('electron/package.json').version,
      publish: null,
      npmRebuild: false,
      directories: { output: process.env.AVEN_NAME ? 'installer/renamed' : 'installer', buildResources: 'build' },
      files: ['dist/**', 'package.json', '!node_modules/**', '!dist/ai/**', '!dist/ai-build/**'],
      // The server AI apps run, and the extension file: beside app.asar, so that another program can run the server.
      extraResources: [{ from: 'dist/ai', to: 'ai' }],
      // The reader of words in pictures runs as files of its own, with the packages it needs beside it.
      asarUnpack: ['dist/ocr/**'],
      electronLanguages: ['en-US', 'en-GB', 'hi'],
      win: { icon: 'build/icon.png', signExecutable: false, executableName: 'Aven 2' },
      nsis: {
        oneClick: true,
        perMachine: false,
        deleteAppDataOnUninstall: false,
        // A small program of somebody else's that only an updater would use, for all users of a computer. Aven has none.
        packElevateHelper: false,
        artifactName: 'Aven-Setup-${version}.${ext}',
        // "Open with" for the kinds Aven can bring in, without becoming the program that opens any of them.
        include: 'build/installer.nsh',
      },
    },
  })
  .then((files) => process.stdout.write(`${files.join('\n')}\n`))
  .catch((e) => {
    process.stderr.write(`${e.stack}\n`);
    process.exit(1);
  });
