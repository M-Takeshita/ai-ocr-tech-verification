"use client";

import { useState } from "react";

import { Button, Card, Input, SectionTitle, Select } from "@/components/ui";
import type { Provider } from "@/lib/types";

const providers: Provider[] = ["gemini", "openai", "claude"];

export default function SettingsPage() {
  const [settings, setSettings] = useState({
    drawingRead: "gemini",
    designExtract: "openai",
    similarityReason: "claude",
    commentExtract: "gemini",
    reflectionCheck: "openai",
    geminiModel: "gemini-2.5-flash",
    openaiModel: "gpt-4.1",
    claudeModel: "claude-3-5-sonnet",
  });

  function updateField(field: keyof typeof settings, value: string) {
    setSettings((prev) => ({ ...prev, [field]: value }));
  }

  return (
    <div className="space-y-8">
      <SectionTitle eyebrow="Settings" title="AIプロバイダー設定" body="処理ごとに AI プロバイダーを切り替える運用画面です。PoC 段階のためフロントローカル state で保持しています。" />
      <Card className="grid gap-5 md:grid-cols-2">
        <div className="space-y-4">
          <label className="block">
            <div className="mb-2 text-sm">図面・仕様書読取</div>
            <Select value={settings.drawingRead} onChange={(event) => updateField("drawingRead", event.target.value)}>
              {providers.map((provider) => <option key={provider}>{provider}</option>)}
            </Select>
          </label>
          <label className="block">
            <div className="mb-2 text-sm">設計条件抽出</div>
            <Select value={settings.designExtract} onChange={(event) => updateField("designExtract", event.target.value)}>
              {providers.map((provider) => <option key={provider}>{provider}</option>)}
            </Select>
          </label>
          <label className="block">
            <div className="mb-2 text-sm">類似理由生成</div>
            <Select value={settings.similarityReason} onChange={(event) => updateField("similarityReason", event.target.value)}>
              {providers.map((provider) => <option key={provider}>{provider}</option>)}
            </Select>
          </label>
          <label className="block">
            <div className="mb-2 text-sm">手書き指摘抽出</div>
            <Select value={settings.commentExtract} onChange={(event) => updateField("commentExtract", event.target.value)}>
              {providers.map((provider) => <option key={provider}>{provider}</option>)}
            </Select>
          </label>
          <label className="block">
            <div className="mb-2 text-sm">計算書反映判定</div>
            <Select value={settings.reflectionCheck} onChange={(event) => updateField("reflectionCheck", event.target.value)}>
              {providers.map((provider) => <option key={provider}>{provider}</option>)}
            </Select>
          </label>
        </div>
        <div className="space-y-4">
          <label className="block">
            <div className="mb-2 text-sm">Geminiモデル</div>
            <Input value={settings.geminiModel} onChange={(event) => updateField("geminiModel", event.target.value)} />
          </label>
          <label className="block">
            <div className="mb-2 text-sm">OpenAIモデル</div>
            <Input value={settings.openaiModel} onChange={(event) => updateField("openaiModel", event.target.value)} />
          </label>
          <label className="block">
            <div className="mb-2 text-sm">Claudeモデル</div>
            <Input value={settings.claudeModel} onChange={(event) => updateField("claudeModel", event.target.value)} />
          </label>
          <Button className="w-full">保存</Button>
        </div>
      </Card>
    </div>
  );
}
