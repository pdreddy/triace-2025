import { logger } from "firebase-functions";
import { onValueWritten } from "firebase-functions/v2/database";
import { onRequest } from "firebase-functions/v2/https";
import { getPrimaryDatabase, getSecondaryDatabase } from "./firebase";

export const syncRealtimeDatabaseToSecondary = onValueWritten(
  "*",
  async (event) => {
    const path = event.ref || "/";
    const sourceData = event.data?.after;

    try {
      const secondaryReference = getSecondaryDatabase().ref(path);

      if (!sourceData?.exists()) {
        await secondaryReference.remove();
        logger.info("Deleted value in secondary Realtime Database", { path });
        return;
      }

      await secondaryReference.set(sourceData.val());
      logger.info("Synced value to secondary Realtime Database", { path });
    } catch (error) {
      logger.error("Failed to sync value to secondary Realtime Database", {
        path,
        error,
      });
      throw error;
    }
  },
);

export const copyAllRealtimeDatabaseToSecondary = onRequest(
  { invoker: "public", timeoutSeconds: 540 },
  async (request, response) => {
    if (request.method !== "POST" || request.query.confirm !== "copy-all") {
      response.status(403).json({
        ok: false,
        error: "Send a POST request with ?confirm=copy-all to run the temporary backfill.",
      });
      return;
    }

    try {
      const path = typeof request.query.path === "string" && request.query.path.trim()
        ? request.query.path.trim().replace(/^\/+|\/+$/g, "")
        : "/";
      const sourceSnapshot = await getPrimaryDatabase().ref(path).get();
      const secondaryReference = getSecondaryDatabase().ref(path);

      if (!sourceSnapshot.exists()) {
        await secondaryReference.remove();
        logger.info("Backfill removed secondary Realtime Database path because source is empty", { path });
        response.status(200).json({ ok: true, path, copied: false, deleted: true });
        return;
      }

      await secondaryReference.set(sourceSnapshot.val());
      logger.info("Backfill copied source Realtime Database path to secondary project", { path });
      response.status(200).json({ ok: true, path, copied: true });
    } catch (error) {
      logger.error("Failed to backfill Realtime Database to secondary project", { error });
      response.status(500).json({ ok: false, error: "Backfill failed. Check Cloud Functions logs." });
    }
  },
);
