// Header, menus, sign-in and the connection notice around every page.
import React, { useEffect, useRef, useState } from "react";
import { useProblem, useSeason } from "../api/season.js";
import { signOut, useRole } from "../api/session.js";
import { install, useInstall } from "../lib/install.js";
import { setTheme, useTheme } from "../lib/theme.js";
import { useAction } from "../lib/useAction.js";
import SignIn from "./SignIn.jsx";
import { Feedback, Icon } from "./ui.jsx";

const links = [
  ["index", "Home", "home"],
  ["schedule", "Schedule", "schedule"],
  ["standings", "Standings", "standings"],
  ["playoffs", "Playoffs", "playoffs"],
  ["scoring", "Enter score", "score"],
  ["history", "Results", "results"],
  ["performance", "Performance", "performance"],
  ["teams", "Teams", "teams"],
  ["rules", "Rules", "rules"],
];
const tabs = ["index", "schedule", "scoring", "standings"];

function Dialog({ open, close, title, children }) {
  const ref = useRef();
  useEffect(() => {
    if (open) ref.current.showModal();
    else ref.current.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={close}
      onClick={(e) => e.target === ref.current && close()}
    >
      <div className="dialog-body">
        <header>
          <h2>{title}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={close}>
            <Icon name="close" />
          </button>
        </header>
        {open && children}
      </div>
    </dialog>
  );
}
export default function Layout({ page, children }) {
  const role = useRole();
  const theme = useTheme();
  const other = theme === "dark" ? "light" : "dark";
  const otherName = other === "light" ? "Day" : "Night";
  const problem = useProblem();
  const app = useInstall();
  const loaded = useSeason();
  const [panel, setPanel] = useState("");
  const leaving = useAction();
  const close = () => {
    setPanel("");
    leaving.clear();
  };
  const link = ([id, label, icon]) => (
    <a
      key={id}
      href={id + ".html"}
      aria-current={page === id ? "page" : undefined}
    >
      <Icon name={icon} />
      {label}
    </a>
  );
  const who = role === "ADMIN" ? "Admin" : "Team " + role;
  return (
    <>
      <header className="site-head">
        <a className="brand" href="index.html">
          <span>
            <img src="/triace-logo.png" alt="" width="60" height="40" />
          </span>
          <b>TriAce</b>
        </a>
        <nav id="siteNav" aria-label="Main">
          {links.map(link)}
        </nav>
        <button
          type="button"
          className="theme"
          id="theme"
          aria-label={otherName + " theme"}
          onClick={() => setTheme(other)}
        >
          <Icon name={other === "light" ? "sun" : "moon"} />
          <span>
            {otherName}
            <i> theme</i>
          </span>
        </button>
        <button
          type="button"
          className="account"
          id="account"
          onClick={() => setPanel("account")}
        >
          <Icon name="user" />
          {role ? who : "Sign in"}
        </button>
      </header>
      <nav className="club-return" aria-label="Club">
        <a href="/home" aria-label="All Formats">← All Formats</a>
        <a href="/rules">Team registration</a>
        <a href="/league">Club league</a>
      </nav>
      {problem && loaded && (
        <p id="connectionStatus" role="status">
          Scores may be out of date. {problem}
        </p>
      )}
      {children}
      <footer className="site-foot">
        {app === "ready" && (
          <button type="button" className="button quiet" id="install" onClick={install}>
            Install the TriAce app
          </button>
        )}
        {app === "apple" && (
          <p>To install this as an app, tap Share, then Add to Home Screen.</p>
        )}
        <p>TriAce Tennis · Powered by Prosper Open</p>
      </footer>
      <nav className="tabs" aria-label="Quick menu">
        {links.filter(([id]) => tabs.includes(id)).sort(
          (a, b) => tabs.indexOf(a[0]) - tabs.indexOf(b[0]),
        ).map(link)}
        <button
          type="button"
          id="menuBtn"
          aria-current={tabs.includes(page) ? undefined : "page"}
          onClick={() => setPanel("menu")}
        >
          <Icon name="more" />
          More
        </button>
      </nav>
      <Dialog open={panel === "menu"} close={close} title="Menu">
        <nav className="menu" aria-label="All pages">
          {links.map(link)}
        </nav>
      </Dialog>
      <Dialog
        open={panel === "account"}
        close={close}
        title={role ? "Signed in" : "Sign in"}
      >
        {role ? (
          <div className="sign-in">
            <p>
              {role === "ADMIN"
                ? "You can enter, edit and delete every score and update every team."
                : `You can enter scores for ${role} and update its balls and fees.`}
            </p>
            <button
              type="button"
              className="button quiet"
              disabled={leaving.busy}
              onClick={async () => (await leaving.run(signOut)) && close()}
            >
              Sign out of {who}
            </button>
            <Feedback action={leaving} />
          </div>
        ) : (
          <SignIn onDone={close} />
        )}
      </Dialog>
    </>
  );
}
