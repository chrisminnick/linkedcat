import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { expect, it } from 'vitest';

async function freePort(): Promise<number> {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
}

it('exits cleanly on SIGTERM', async () => {
  const port = await freePort();
  const server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore',
  });
  try {
    const healthy = async () => {
      try {
        return (await fetch(`http://127.0.0.1:${port}/health`)).ok;
      } catch {
        return false;
      }
    };
    const deadline = Date.now() + 15_000;
    while (!(await healthy())) {
      if (Date.now() > deadline) throw new Error('the server did not start');
      await sleep(100);
    }
    const exited = once(server, 'exit');
    server.kill('SIGTERM');
    const [code, signal] = await Promise.race([
      exited,
      sleep(5_000).then(() => ['still running', null]),
    ]);
    expect({ code, signal }).toEqual({ code: 0, signal: null });
  } finally {
    server.kill('SIGKILL');
  }
}, 25_000);
