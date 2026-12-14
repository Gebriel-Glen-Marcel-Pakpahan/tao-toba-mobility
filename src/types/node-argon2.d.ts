declare module "node:crypto" {
  interface Argon2Parameters {
    message: string | Buffer;
    nonce: Buffer;
    parallelism: number;
    tagLength: number;
    memory: number;
    passes: number;
  }

  export function argon2Sync(
    algorithm: "argon2d" | "argon2i" | "argon2id",
    parameters: Argon2Parameters
  ): Buffer;
}
