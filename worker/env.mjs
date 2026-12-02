// Loads .env for plain Node runs (worker, scripts).
// Next.js loads .env itself; the worker does not run inside Next.
import { config } from "dotenv";

config({ path: ".env", quiet: true });
