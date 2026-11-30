import { bindings, defineConfig, triggers } from "cf/config";
import { DOMAIN } from "./config.ts";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "download",
		compatibilityDate: "2026-11-04",
		entrypoint,
		domains: [DOMAIN],
		workersDev: false,
		env: {
			BUCKET: bindings.r2({ name: "download-files" }),
			TOKEN: bindings.secret(),
		},
		// Sweep expired files every 10 minutes (downloads are refused at expiry regardless).
		triggers: [triggers.scheduled({ schedule: "*/10 * * * *" })],
	},
});
