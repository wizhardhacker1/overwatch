import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { argon2id, argon2Verify } from "hash-wasm";

export async function hashPassword(password: string): Promise<string> {
  return argon2id({
    password,
    salt: randomBytes(16),
    parallelism: 1,
    iterations: 2,
    memorySize: 19456,
    hashLength: 32,
    outputType: "encoded",
  });
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (hash.startsWith("$argon2id$")) {
    return argon2Verify({ password, hash });
  }
  return bcrypt.compare(password, hash);
}
