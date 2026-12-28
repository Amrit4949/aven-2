/* A stand-in for Tailscale's command in tests: it answers as version 1.106.8's source says the command does. What it
   says is read from the JSON file FAKE_TAILSCALE names; every command it is given is written down beside that file,
   and the running funnel writes its process id there, so that a test can see that it ended.

     { "backend": "Running", "name": "aven-test.tail1234.ts.net.", "serving": null,
       "funnel": "ok" | "allow" | "https" | "noattr" | "exit" | "silent" } */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

const file = process.env.FAKE_TAILSCALE;
const state = JSON.parse(readFileSync(file, 'utf8'));
const args = process.argv.slice(2);
appendFileSync(`${file}.log`, `${JSON.stringify(args)}\n`);
const out = (text) => process.stdout.write(`${text}\n`);

if (args[0] === 'status') {
  out(JSON.stringify({ BackendState: state.backend ?? 'Running', Self: { DNSName: state.name ?? 'aven-test.tail1234.ts.net.' } })); // prettier-ignore
} else if (args[0] === 'funnel' && args[1] === 'status') {
  out(JSON.stringify(state.serving ?? {}, null, 2));
} else if (args[0] === 'funnel') {
  const target = args.at(-1);
  const name = (state.name ?? 'aven-test.tail1234.ts.net.').replace(/\.$/, '');
  const stay = () => setInterval(() => undefined, 1000);
  switch (state.funnel ?? 'ok') {
    case 'ok':
      writeFileSync(`${file}.pid`, String(process.pid));
      out(`Available on the internet:\n\nhttps://${name}/\n|-- proxy ${target}\n\nPress Ctrl+C to exit.`);
      stay();
      break;
    case 'allow':
      out('\nFunnel is not enabled on your tailnet.\nTo enable, visit:\n');
      out('\n         https://login.tailscale.com/f/funnel?node=nMadeUp\n');
      stay();
      break;
    case 'https':
      process.stderr.write('Funnel not available; HTTPS must be enabled. See https://tailscale.com/s/https.\n');
      process.exit(1);
      break;
    case 'noattr':
      process.stderr.write('Funnel not available; "funnel" node attribute not set. See https://tailscale.com/s/no-funnel.\n'); // prettier-ignore
      process.exit(1);
      break;
    case 'exit':
      writeFileSync(`${file}.pid`, String(process.pid));
      out(`Available on the internet:\n\nhttps://${name}/\n|-- proxy ${target}\n`);
      setTimeout(() => process.exit(0), 300);
      break;
    default:
      stay();
  }
}
