import "./styles/base.css";
import "./styles/parts.css";
import "./styles/pages.css";
import React from "react";
import { createRoot } from "react-dom/client";
import Layout from "./components/Layout.jsx";
import Home from "./pages/Home.jsx";
import Performance from "./pages/Performance.jsx";
import Playoffs from "./pages/Playoffs.jsx";
import Results from "./pages/Results.jsx";
import Rules from "./pages/Rules.jsx";
import Schedule from "./pages/Schedule.jsx";
import Score from "./pages/Score.jsx";
import Standings from "./pages/Standings.jsx";
import Teams from "./pages/Teams.jsx";

// Address, tab title and page. Older addresses keep working.
const pages = {
  index: ["Home", Home],
  schedule: ["Schedule", Schedule],
  "schedule-b": ["Schedule", Schedule],
  standings: ["Standings", Standings],
  playoffs: ["Playoffs", Playoffs],
  scoring: ["Enter score", Score],
  scorecard: ["Enter score", Score],
  history: ["Results", Results],
  performance: ["Performance", Performance],
  teams: ["Teams", Teams],
  rules: ["Rules", Rules],
};
const menu = { "schedule-b": "schedule", scorecard: "scoring" };
const name = location.pathname.slice("/triace/".length).replace(/\.html$/, "") || "index";
const page = Object.hasOwn(pages, name) ? name : "index";
const [title, Page] = pages[page];
document.title = title + " · TriAce Tennis";
createRoot(document.getElementById("root")).render(
  <Layout page={menu[page] ?? page}>
    <Page page={page} />
  </Layout>,
);
