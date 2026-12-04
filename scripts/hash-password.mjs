import crypto from 'node:crypto';
import readline from 'node:readline';
import { hashPassword } from '../lib/auth.js';

if (process.argv.includes('--session-secret')) {
  console.log(crypto.randomBytes(48).toString('base64url'));
  process.exit(0);
}

function readPassword() {
  if (!process.stdin.isTTY) {
    return new Promise(resolve => readline.createInterface({ input: process.stdin }).once('line', resolve).once('close', () => resolve('')));
  }
  return new Promise(resolve => {
    process.stdout.write('请输入密码（输入时不显示）: ');
    let value = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', function onData(ch) {
      for (const c of ch) {
        if (c === '\r' || c === '\n' || c === '\u0004') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off('data', onData);
          process.stdout.write('\n');
          return resolve(value);
        }
        if (c === '\u0003') process.exit(130);
        if (c === '\u007f' || c === '\b') value = value.slice(0, -1);
        else value += c;
      }
    });
  });
}

const password = await readPassword();
if (password.length < 10) {
  console.error('密码至少 10 位。');
  process.exit(1);
}
console.log(await hashPassword(password));
