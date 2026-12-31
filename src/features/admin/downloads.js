import { registrationsCsv } from '@traice/core/tournament.js';
import { registrationsText } from '@traice/core/backupText.js';

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function registrationDownloads(teams, data, captainOnly) {
  // A full copy of what the admin can read (private registrations + the public tournament data), saved as a JSON file on this device.
  function exportBackup() {
    const { fixtures, tiers, settings, tierConfig, leagueRules, calendar, earlyBird, schedules, season, seasons } =
      data || {};
    const blob = new Blob(
      [
        JSON.stringify(
          {
            backedUpAt: new Date().toISOString(),
            registrations: teams,
            settings,
            tierConfig,
            leagueRules,
            calendar,
            earlyBird,
            schedules,
            fixtures,
            tiers,
            season,
            seasons,
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    );
    download(blob, `traice-backup-${new Date().toISOString().slice(0, 10)}.json`);
  }
  function exportText() {
    const blob = new Blob([registrationsText(teams, data?.tierConfig || {})], {
      type: 'text/plain;charset=utf-8',
    });
    download(blob, `traice-registrations-${new Date().toISOString().slice(0, 10)}.txt`);
  }
  function exportCsv() {
    const blob = new Blob(['﻿' + registrationsCsv(teams, data?.tierConfig || {}, { captainOnly })], {
      type: 'text/csv;charset=utf-8;',
    });
    download(blob, `traice-registrations-${new Date().toISOString().slice(0, 10)}.csv`);
  }
  return { exportBackup, exportText, exportCsv };
}
