"use client";

import { useState } from "react";
import type { PrintGraph } from "@/shared/components/dashboard/graph-model";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Switch } from "@/shared/ui/switch";

/** Asked before a PDF or Print: whether graphs go in, and which ones. Everything starts on. */
export function GraphChoice({ graphs, onContinue, onCancel }: { graphs: readonly PrintGraph[]; onContinue: (chosen: PrintGraph[]) => void; onCancel: () => void }) {
  const [include, setInclude] = useState(true);
  const [left, setLeft] = useState<string[]>([]);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Graphs in this file</DialogTitle>
          <DialogDescription>Graphs are added after the records.</DialogDescription>
        </DialogHeader>
        <label className="tw:flex tw:items-center tw:gap-3 tw:text-sm tw:font-medium">
          <Switch aria-label="Include graphs" checked={include} onCheckedChange={setInclude} />
          Include graphs
        </label>
        {include ? (
          <ul className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:gap-2 tw:p-0">
            {graphs.map((graph) => (
              <li key={graph.id}>
                <label className="tw:flex tw:items-center tw:gap-2 tw:text-sm">
                  <Checkbox
                    aria-label={graph.title}
                    checked={!left.includes(graph.id)}
                    onCheckedChange={(checked) => setLeft((current) => (checked ? current.filter((id) => id !== graph.id) : [...current, graph.id]))}
                  />
                  {graph.title}
                </label>
              </li>
            ))}
          </ul>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
          <Button type="button" onClick={() => onContinue(include ? graphs.filter((graph) => !left.includes(graph.id)) : [])}>Continue</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
