// One-time interactive login. Run in YOUR terminal:  yarn login
// It asks for your phone, the code Telegram sends, and 2FA password if set,
// then prints a TG_SESSION string. Paste that into worker/.env.
import input from "input";
import { makeClient } from "./telegram.js";

const client = makeClient("");

await client.start({
  phoneNumber: async () => await input.text("Phone number (with country code, e.g. +49...): "),
  password: async () => await input.text("2FA password (blank if none): "),
  phoneCode: async () => await input.text("Code Telegram just sent you: "),
  onError: (err) => console.error(err),
});

console.log("\n✅ Logged in.\n");
console.log("Copy this into worker/.env as TG_SESSION:\n");
console.log(client.session.save());
console.log("");
await client.disconnect();
process.exit(0);
