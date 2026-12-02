// Registers the "@/" alias loader for plain Node runs (worker + scripts).
//   node --import ./worker/register.mjs worker/index.mjs
import { register } from "node:module";
import { pathToFileURL } from "node:url";

register("./loader.mjs", pathToFileURL(import.meta.filename));
