import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { google } from "googleapis";
import type { OAuth2Client } from "google-auth-library";

const SCOPES = [
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/gmail.send",
];

interface StoredCredentialsFile {
  installed?: {
    client_id: string;
    client_secret: string;
    redirect_uris?: string[];
  };
  web?: {
    client_id: string;
    client_secret: string;
    redirect_uris?: string[];
  };
}

export function getConfigDir(): string {
  return (
    process.env.SUBSTACK_DIGEST_CONFIG_DIR ||
    path.join(os.homedir(), ".config", "substack-daily-digest")
  );
}

export function getCredentialsPath(): string {
  return path.join(getConfigDir(), "credentials.json");
}

export function getTokenPath(): string {
  return path.join(getConfigDir(), "token.json");
}

function loadClientConfig(): { clientId: string; clientSecret: string } {
  const credentialsPath = getCredentialsPath();
  if (!fs.existsSync(credentialsPath)) {
    throw new Error(
      `Google OAuth credentials not found at ${credentialsPath}. ` +
        `Download a Desktop App OAuth client JSON from Google Cloud Console and save it there, then run: npm run auth`
    );
  }

  const raw = JSON.parse(
    fs.readFileSync(credentialsPath, "utf8")
  ) as StoredCredentialsFile;
  const entry = raw.installed || raw.web;
  if (!entry?.client_id || !entry?.client_secret) {
    throw new Error(
      `Invalid Google OAuth credentials file at ${credentialsPath}. Expected an "installed" or "web" client_id and client_secret.`
    );
  }

  return {
    clientId: entry.client_id,
    clientSecret: entry.client_secret,
  };
}

export async function getAuthorizedClient(): Promise<OAuth2Client> {
  const { clientId, clientSecret } = loadClientConfig();
  const tokenPath = getTokenPath();

  if (!fs.existsSync(tokenPath)) {
    throw new Error(
      `Gmail is not authenticated yet. Run "node mcp-server/dist/index.js auth" in your terminal to sign in with Google.`
    );
  }

  const token = JSON.parse(fs.readFileSync(tokenPath, "utf8"));
  const client = new google.auth.OAuth2(clientId, clientSecret);
  client.setCredentials(token);

  client.on("tokens", (updated) => {
    const merged = { ...token, ...updated };
    fs.mkdirSync(getConfigDir(), { recursive: true });
    fs.writeFileSync(tokenPath, JSON.stringify(merged, null, 2), {
      mode: 0o600,
    });
  });

  return client;
}

export async function runInteractiveAuth(): Promise<void> {
  const { clientId, clientSecret } = loadClientConfig();
  fs.mkdirSync(getConfigDir(), { recursive: true });

  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Could not bind a local loopback port for OAuth.");
  }

  const redirectUri = `http://127.0.0.1:${address.port}/oauth2callback`;
  const client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);

  const authUrl = client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES,
  });

  console.log("\nOpen this URL in your browser to connect Gmail:\n");
  console.log(authUrl);
  console.log("\nWaiting for Google OAuth callback...");

  const code = await new Promise<string>((resolve, reject) => {
    server.on("request", (req, res) => {
      try {
        const reqUrl = new URL(req.url || "/", redirectUri);
        if (reqUrl.pathname !== "/oauth2callback") {
          res.writeHead(404);
          res.end("Not found");
          return;
        }
        const errorParam = reqUrl.searchParams.get("error");
        if (errorParam) {
          res.writeHead(400, { "Content-Type": "text/plain" });
          res.end(`Authorization failed: ${errorParam}`);
          reject(new Error(`Authorization failed: ${errorParam}`));
          return;
        }
        const authCode = reqUrl.searchParams.get("code");
        if (!authCode) {
          res.writeHead(400, { "Content-Type": "text/plain" });
          res.end("Missing authorization code.");
          reject(new Error("Missing authorization code."));
          return;
        }
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end("Gmail connected! You can close this tab and return to your terminal.");
        resolve(authCode);
      } catch (err) {
        reject(err);
      }
    });
  }).finally(() => {
    server.close();
  });

  const { tokens } = await client.getToken(code);
  const tokenPath = getTokenPath();
  fs.writeFileSync(tokenPath, JSON.stringify(tokens, null, 2), { mode: 0o600 });
  console.log(`\nSaved Gmail token to ${tokenPath}`);
}
