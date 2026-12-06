"use client";

import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import { Feedback } from "./ui";

export function loadRepairStage<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  let component: ComponentType<Props> | undefined;
  let pending: Promise<ComponentType<Props>> | undefined;
  return {
    ready: () => component,
    load: () => pending ??= load().then(loaded => {
      component = loaded;
      return loaded;
    }, error => {
      pending = undefined;
      throw error;
    }),
  };
}

export function RepairStage<Props extends object>({ stage, stageProps, label }: {
  stage: ReturnType<typeof loadRepairStage<Props>>;
  stageProps: Props;
  label: string;
}) {
  const [Component, setComponent] = useState(() => stage.ready());
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (Component) return;
    let active = true;
    void stage.load().then(loaded => {
      if (active) setComponent(() => loaded);
    }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt, Component, stage]);

  if (Component) return <Component {...stageProps} />;
  return <div className="stage-feedback">
    {failed ? <>
      <Feedback error>This step could not load. Check the connection and retry. Your repair is still open.</Feedback>
      <button type="button" className="button secondary" onClick={() => {
        // The stage button disappears during loading. Leave focus on the stage heading.
        document.getElementById("repair-stage-heading")?.focus();
        setFailed(false);
        setAttempt(previous => previous + 1);
      }}>Retry loading this step</button>
    </> : <div className="panel repair-skeleton" role="status">Opening {label}…<span /><span /><span /></div>}
  </div>;
}
