import type { Experience } from "@/modules/experiences/types";

export type ExperiencePublicationAction = {
  label: "Publish" | "Archive";
  confirmTitle: (experienceTitle: string) => string;
  description: string;
  confirmText: string;
  successTitle: string;
  errorTitle: string;
};

/** The publication action is Publish while the record is not live; Archive takes a published record down. */
export function experiencePublicationAction(published: boolean): ExperiencePublicationAction {
  return published
    ? {
        label: "Archive",
        confirmTitle: (experienceTitle) => `Archive ${experienceTitle}?`,
        description: "The card disappears from the public website and its own page stops being offered. The content is kept and can be published again.",
        confirmText: "Archive",
        successTitle: "Experience archived.",
        errorTitle: "Could not archive the experience.",
      }
    : {
        label: "Publish",
        confirmTitle: (experienceTitle) => `Publish ${experienceTitle}?`,
        description: "The experience appears on the public website.",
        confirmText: "Publish",
        successTitle: "Experience published.",
        errorTitle: "Could not publish the experience.",
      };
}

/** New records start as drafts; editing keeps the current publication state. */
export function experienceDialogDescription(experience: Experience | null): string {
  if (experience?.standard) {
    return "The three original destinations keep their designed detail sections; changes update their cards, and archiving hides the page.";
  }
  if (experience) return "Changes update the public card and page. Publication stays as it is.";
  return "The experience is saved as a draft. Publish it from the actions menu when it is ready.";
}

export function experienceSaveMessage(experience: Experience | null, saved: Experience): string {
  if (experience) return `Experience updated${saved.published ? " and published" : " (still a draft)"}.`;
  return `Experience saved${saved.published ? " and published" : " as a draft"}.`;
}

export function experienceStateLabel(published: boolean): "Published" | "Draft" {
  return published ? "Published" : "Draft";
}
