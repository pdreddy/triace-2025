import { cert, getApps, initializeApp } from "firebase-admin/app";
import type { App } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import type { Database } from "firebase-admin/database";

const primaryApp: App = getApps().find((app) => app.name === "[DEFAULT]") ?? initializeApp();

const secondaryProjectId = process.env.SECONDARY_FIREBASE_PROJECT_ID || "po-bid";
const secondaryDatabaseUrl =
  process.env.SECONDARY_FIREBASE_DATABASE_URL || "https://po-bid-default-rtdb.firebaseio.com";

function getSecondaryCredential() {
  const clientEmail = process.env.SECONDARY_FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.SECONDARY_FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!clientEmail || !privateKey) {
    throw new Error(
      "SECONDARY_FIREBASE_CLIENT_EMAIL and SECONDARY_FIREBASE_PRIVATE_KEY must be set for the po-bid service account.",
    );
  }

  return cert({
    projectId: secondaryProjectId,
    clientEmail,
    privateKey,
  });
}

export function getPrimaryDatabase(): Database {
  return getDatabase(primaryApp);
}

export function getSecondaryDatabase(): Database {
  const secondaryApp: App =
    getApps().find((app) => app.name === "secondary") ??
    initializeApp(
      {
        credential: getSecondaryCredential(),
        projectId: secondaryProjectId,
        databaseURL: secondaryDatabaseUrl,
      },
      "secondary",
    );

  return getDatabase(secondaryApp);
}
