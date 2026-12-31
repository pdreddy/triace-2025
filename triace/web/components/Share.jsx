// WhatsApp buttons. Nothing is sent until the visitor picks a chat there.
import React from "react";
import { resultMessage, standingsMessage, whatsappLink } from "../../core/share.js";
import { Icon } from "./ui.jsx";

const page = (name) => location.origin + "/triace/" + name + ".html";
const Share = ({ message, label }) => (
  <a
    className="button quiet share"
    href={whatsappLink(message)}
    target="_blank"
    rel="noopener noreferrer"
    aria-label={label + " on WhatsApp"}
  >
    <Icon name="share" />
    WhatsApp
  </a>
);
export const ShareResult = ({ result, round }) => (
  <Share
    label="Share this result"
    message={resultMessage(result, result.stage || "Round " + round, page("history"))}
  />
);
export const ShareStandings = ({ group, rows }) =>
  rows.some((r) => r.matches) && (
    <Share
      label={"Share Group " + group + " standings"}
      message={standingsMessage(group, rows, page("standings"))}
    />
  );
