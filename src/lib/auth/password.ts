import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";

const COST = 1 << 15;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 1;
const KEY_LENGTH = 64;
const MAX_MEMORY = 64 * 1024 * 1024;
const DUMMY_KEY = Buffer.alloc(KEY_LENGTH);

async function derive(
  password: string,
  salt: Buffer,
  cost: number,
  blockSize: number,
  parallelization: number,
) {
  return new Promise<Buffer>((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      KEY_LENGTH,
      {
        N: cost,
        r: blockSize,
        p: parallelization,
        maxmem: MAX_MEMORY,
      },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derivedKey = await derive(
    password,
    salt,
    COST,
    BLOCK_SIZE,
    PARALLELIZATION,
  );

  return [
    "scrypt",
    COST,
    BLOCK_SIZE,
    PARALLELIZATION,
    salt.toString("base64url"),
    derivedKey.toString("base64url"),
  ].join("$");
}

export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  const parts = storedHash?.split("$") ?? [];
  const [algorithm, costText, blockText, parallelText, saltText, hashText] =
    parts;
  const cost = Number(costText);
  const blockSize = Number(blockText);
  const parallelization = Number(parallelText);
  const validFormat =
    parts.length === 6 &&
    algorithm === "scrypt" &&
    cost === COST &&
    blockSize === BLOCK_SIZE &&
    parallelization === PARALLELIZATION &&
    /^[A-Za-z0-9_-]{22}$/.test(saltText ?? "") &&
    /^[A-Za-z0-9_-]{86}$/.test(hashText ?? "");
  const salt = validFormat
    ? Buffer.from(saltText, "base64url")
    : Buffer.from("invalid-account-salt");
  const expected = validFormat ? Buffer.from(hashText, "base64url") : DUMMY_KEY;
  const actual = await derive(
    password,
    salt,
    COST,
    BLOCK_SIZE,
    PARALLELIZATION,
  );
  const matches =
    expected.length === actual.length && timingSafeEqual(expected, actual);

  return validFormat && matches;
}
