import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import { config as loadDotEnv } from "dotenv";
import { Pool } from "pg";

loadDotEnv({ path: ".env.local" });
loadDotEnv();

const scrypt = promisify(scryptCallback);

function prompt(label) {
  return new Promise((resolve) => {
    process.stdout.write(label);
    let value = "";
    process.stdin.setEncoding("utf8");
    process.stdin.resume();
    process.stdin.on("data", function onData(chunk) {
      const input = String(chunk);
      const lineEnd = input.search(/[\r\n]/);
      if (lineEnd !== -1) {
        value += input.slice(0, lineEnd);
        process.stdin.pause();
        process.stdin.off("data", onData);
        process.stdout.write("\n");
        resolve(value);
        return;
      }
      value += input;
    });
  });
}

function promptHidden(label) {
  return new Promise((resolve, reject) => {
    if (
      !process.stdin.isTTY ||
      typeof process.stdin.setRawMode !== "function"
    ) {
      reject(new Error("Run this command from an interactive terminal."));
      return;
    }

    process.stdout.write(label);
    process.stdin.setRawMode(true);
    process.stdin.setEncoding("utf8");
    process.stdin.resume();
    let value = "";
    const onData = (chunk) => {
      for (const character of String(chunk)) {
        if (character === "\u0003") {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off("data", onData);
          reject(new Error("Bootstrap cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = value.slice(0, -1);
        } else {
          value += character;
        }
      }
    };
    process.stdin.on("data", onData);
  });
}

const email = (await prompt("SUPER_ADMIN email: ")).trim().toLowerCase();
const name = (await prompt("Name: ")).trim();
const password = await promptHidden("Password (min. 12 characters): ");

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required. Configure it in .env.local.");
}
if (
  !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
  email.length > 254 ||
  !name ||
  name.length > 200 ||
  password.length < 12 ||
  password.length > 128
) {
  throw new Error("Invalid email, name, or password length.");
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();

try {
  await client.query("BEGIN");
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('user-bootstrap', 0))",
  );
  const { rows } = await client.query(
    "SELECT count(*)::int AS total FROM users WHERE role = 'SUPER_ADMIN'",
  );
  if (rows[0].total !== 0) {
    throw new Error(
      "A SUPER_ADMIN already exists. Ask an existing SUPER_ADMIN to create the account.",
    );
  }

  const salt = randomBytes(16);
  const derivedKey = await scrypt(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  const passwordHash = [
    "scrypt",
    32768,
    8,
    1,
    salt.toString("base64url"),
    derivedKey.toString("base64url"),
  ].join("$");

  const { rows: existingUsers } = await client.query(
    "SELECT id FROM users WHERE lower(email) = $1 LIMIT 1",
    [email],
  );
  let userId;
  if (existingUsers[0]) {
    userId = existingUsers[0].id;
    await client.query(
      `UPDATE users
       SET name = $1, email = $2, password_hash = $3, role = 'SUPER_ADMIN',
           is_active = true, updated_at = now()
       WHERE id = $4`,
      [name, email, passwordHash, userId],
    );
  } else {
    const { rows: createdUsers } = await client.query(
      `INSERT INTO users (name, email, password_hash, role, is_active)
       VALUES ($1, $2, $3, 'SUPER_ADMIN', true)
       RETURNING id`,
      [name, email, passwordHash],
    );
    userId = createdUsers[0].id;
  }

  await client.query(
    `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, after_json)
     VALUES ($1, 'USER_BOOTSTRAPPED', 'user', $1,
       jsonb_build_object('email', $2::text, 'role', 'SUPER_ADMIN'))`,
    [userId, email],
  );
  await client.query("COMMIT");
  process.stdout.write("SUPER_ADMIN bootstrapped successfully.\n");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
