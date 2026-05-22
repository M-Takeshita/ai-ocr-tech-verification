"use client";

import { useEffect, useState } from "react";

import { CalculationWorkbench } from "@/components/calculation-workbench";
import { api } from "@/lib/api";
import type { Project } from "@/lib/types";

export default function CalculationPage() {
  const [projects, setProjects] = useState<Project[]>([]);

  useEffect(() => {
    api.listProjects().then(setProjects).catch(() => {});
  }, []);

  return <CalculationWorkbench projects={projects} />;
}
