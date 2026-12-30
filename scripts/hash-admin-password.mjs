// Tạo giá trị cho biến môi trường ADMIN_PASSWORD_HASH (định dạng scrypt$<salt>$<hash>).
// Dùng: npm run admin:hash            (nhập mật khẩu, không hiện trên màn hình lịch sử lệnh)
//   hoặc: npm run admin:hash -- "mat-khau-dai-it-nhat-12-ky-tu"
import crypto from 'node:crypto';
import readline from 'node:readline';

function hash(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

async function readPassword() {
  if (process.argv[2]) return process.argv[2];
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question('Mật khẩu Admin (>= 12 ký tự): ', (answer) => { rl.close(); resolve(answer); }));
}

const plain = await readPassword();
if (!plain || plain.length < 12) {
  console.error('Mật khẩu phải dài tối thiểu 12 ký tự.');
  process.exit(1);
}
console.log('\nADMIN_PASSWORD_HASH=' + hash(plain));
console.log('\nĐặt giá trị trên (cùng ADMIN_USERNAME) vào Vercel → Settings → Environment Variables, rồi redeploy.');
