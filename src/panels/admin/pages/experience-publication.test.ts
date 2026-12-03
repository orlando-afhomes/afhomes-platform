import { describe, expect, it } from "vitest";
import type { Experience } from "@/modules/experiences/types";
import {
  experienceDialogDescription,
  experiencePublicationAction,
  experienceSaveMessage,
  experienceStateLabel,
} from "./experience-publication";

const experience = (published: boolean): Experience => ({
  id: "experience-qa",
  slug: "qa-experience",
  title: "QA Experience",
  category: "QA",
  summary: "Summary",
  status: "Opening soon",
  statusTone: "upcoming",
  image: { src: "/images/site/pool.webp", alt: "Pool" },
  overview: "Overview",
  highlights: [],
  standard: false,
  published,
  createdAt: "2026-12-03T00:00:00.000Z",
  updatedAt: "2026-12-03T00:00:00.000Z",
});

describe("experience draft and publish copy", () => {
  it("describes a new experience as a draft rather than claiming the save publishes it", () => {
    expect(experienceDialogDescription(null)).toMatch(/draft/i);
    expect(experienceDialogDescription(null)).toMatch(/publish/i);
    expect(experienceDialogDescription(null)).not.toMatch(/valid save publishes/i);
  });

  it("uses Publish for an unpublished experience and Archive for a published one", () => {
    expect(experiencePublicationAction(false).label).toBe("Publish");
    expect(experiencePublicationAction(false).confirmTitle("QA Experience")).toBe("Publish QA Experience?");
    expect(experiencePublicationAction(true).label).toBe("Archive");
    expect(experiencePublicationAction(true).confirmTitle("QA Experience")).toBe("Archive QA Experience?");
    expect(experienceStateLabel(false)).toBe("Draft");
    expect(experienceStateLabel(true)).toBe("Published");
  });

  it("does not tell the user a new draft was published", () => {
    expect(experienceSaveMessage(null, experience(false))).toMatch(/draft/i);
    expect(experienceSaveMessage(null, experience(false))).not.toMatch(/added and published/i);
    expect(experienceSaveMessage(experience(false), experience(false))).toMatch(/draft/i);
    expect(experienceSaveMessage(experience(true), experience(false))).toMatch(/draft/i);
  });
});
