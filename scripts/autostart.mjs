// `npm run autostart` starts the Assist server with Windows, without a window; `npm run autostart -- off` undoes it.
// It is one small file in the Startup folder of the user. The output of the last run is in `server.log` of the data folder.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

if (process.platform !== 'win32') throw new Error('Only for Windows. Elsewhere use Docker Compose or a service.');
const file = join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Startup/Assist.vbs');
if (process.argv[2] === 'off') {
  rmSync(file, { force: true });
  console.log('Assist no longer starts with Windows.');
} else {
  const root = resolve(import.meta.dirname, '..');
  if (!existsSync(join(root, 'dist/client/index.html'))) throw new Error('Run `npm run build` first.');
  const data = resolve(root, process.env.ASSIST_DATA_DIR || '.data');
  mkdirSync(data, { recursive: true });
  // cmd takes the outer quotes away; VBScript writes a quote as two.
  const command = `cmd /c ""${process.execPath}" --import tsx server/index.ts > "${join(data, 'server.log')}" 2>&1"`;
  const quoted = (text) => `"${text.replaceAll('"', '""')}"`;
  const script = [
    'Set shell = CreateObject("WScript.Shell")',
    `shell.CurrentDirectory = ${quoted(root)}`,
    ...(process.env.ASSIST_DATA_DIR ? [`shell.Environment("Process")("ASSIST_DATA_DIR") = ${quoted(data)}`] : []),
    `shell.Run ${quoted(command)}, 0, False`,
  ].join('\r\n');
  // UTF-16 with a mark: a folder may have any letters in its name.
  writeFileSync(file, '\ufeff' + script + '\r\n', 'utf16le');
  console.log(`Assist will start with Windows at http://localhost:3000.\n${file}`);
}
