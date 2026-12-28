/* npm run installer: makes installer/Aven-Setup-<version>.exe, on Windows, Linux or a Mac.
   Away from Windows the builder would start Wine only to read the uninstaller out of the
   finished installer; reading it out directly gives the same file without Wine. */
if (process.platform !== 'win32') require('app-builder-lib/out/util/macosVersion').isMacOsCatalina = () => true;

require('electron-builder')
  .build({
    win: ['nsis'],
    x64: true,
    publish: 'never',
    config: {
      appId: 'app.aven.library',
      productName: 'Aven 2',
      electronVersion: require('electron/package.json').version,
      publish: null,
      npmRebuild: false,
      directories: { output: 'installer', buildResources: 'build' },
      files: ['dist/**', 'package.json', '!node_modules/**', '!dist/ai/**', '!dist/ai-build/**'],
      // The server AI apps run, and the extension file: beside app.asar, so that another program can run the server.
      extraResources: [{ from: 'dist/ai', to: 'ai' }],
      // The reader of words in pictures runs as files of its own, with the packages it needs beside it.
      asarUnpack: ['dist/ocr/**'],
      electronLanguages: ['en-US', 'en-GB', 'hi'],
      win: { icon: 'build/icon.png', signExecutable: false },
      nsis: {
        oneClick: true,
        perMachine: false,
        deleteAppDataOnUninstall: false,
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
