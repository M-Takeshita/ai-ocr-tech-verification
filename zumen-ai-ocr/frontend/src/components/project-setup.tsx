"use client";

import { useEffect, useState, useTransition } from "react";

import { api } from "@/lib/api";
import type { Project } from "@/lib/types";
import { Button, Card, Input, Textarea } from "@/components/ui";

const defaultProjects = [
  { label: "Aゲート", project_type: "completed" },
  { label: "Bゲート", project_type: "completed" },
  { label: "Cゲート", project_type: "completed" },
  { label: "Dゲート", project_type: "target" },
];

export function ProjectSetup({
  onProjectsReady,
}: {
  onProjectsReady: (projects: Project[]) => void;
}) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    api.listProjects().then((response) => {
      setProjects(response);
      onProjectsReady(response);
    }).catch(() => {});
  }, [onProjectsReady]);

  async function ensureProjects() {
    startTransition(() => {
      void (async () => {
        const current = await api.listProjects();
        if (current.length >= 4) {
          setProjects(current);
          onProjectsReady(current);
          return;
        }
        const existingNames = new Set(current.map((project) => project.name));
        const created: Project[] = [];
        for (const project of defaultProjects) {
          if (existingNames.has(project.label)) {
            continue;
          }
          created.push(await api.createProject({ name: project.label, project_type: project.project_type }));
        }
        const combined = current.concat(created);
        setProjects(combined);
        onProjectsReady(combined);
      })();
    });
  }

  return (
    <Card className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-sm font-semibold">案件の初期作成</div>
          <p className="text-sm text-slate-600">A/B/C/D の4案件が未作成ならワンクリックで作成します。</p>
        </div>
        <Button onClick={ensureProjects} disabled={pending}>
          {pending ? "作成中..." : "A/B/C/D を用意"}
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {projects.map((project) => (
          <div key={project.id} className="rounded-2xl border border-line bg-stone-50 px-4 py-3">
            <div className="font-medium">{project.name}</div>
            <div className="text-xs uppercase tracking-[0.2em] text-slate-500">{project.project_type}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}
