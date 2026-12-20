import type { CredentialStore } from "@tv/core";

const PATH = `${Bun.env.HOME ?? "."}/.tv/state.json`;

async function read(): Promise<Record<string, string>> {
  try {
    const file = Bun.file(PATH);
    if (!(await file.exists())) return {};
    return (await file.json()) as Record<string, string>;
  } catch {
    return {};
  }
}

/**
 * Pairing keys live outside the project, in the user's home folder, because a
 * key is tied to the device that paired and is not something to commit.
 */
export async function openCredentials(): Promise<CredentialStore> {
  const data = await read();

  return {
    get: (key) => data[key] || undefined,
    set: (key, value) => {
      if (value) data[key] = value;
      else delete data[key];
      void Bun.write(PATH, `${JSON.stringify(data, null, 2)}\n`);
    },
  };
}
