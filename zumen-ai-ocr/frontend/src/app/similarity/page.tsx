"use client";

import { useState } from "react";

import { ProjectSetup } from "@/components/project-setup";
import { SimilarityWorkbench } from "@/components/similarity-workbench";
import type { Project } from "@/lib/types";

export default function SimilarityPage() {
  const [projects, setProjects] = useState<Project[]>([]);

  return (
    <div className="space-y-8">
      <ProjectSetup onProjectsReady={setProjects} />
      <SimilarityWorkbench projects={projects} />
    </div>
  );
}
