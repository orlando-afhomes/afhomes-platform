"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Camera } from "lucide-react";
import type { PortalLanguage, PortalTier } from "@/modules/customer-portal/types";
import { Button } from "@/shared/ui/button";
import { Face } from "./face";
import type { PhotoText } from "./photo-text";

// Most visits never open the editor, so its code and the dialog load only then.
const PhotoEditor = dynamic(() => import("./photo-editor").then((mod) => mod.PhotoEditor), { ssr: false });

export function PhotoButton({ name, tier, photoUrl, language, text }: { name: string; tier: PortalTier; photoUrl: string | null; language: PortalLanguage; text: PhotoText }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState(photoUrl);
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="member-photo">
      <Face name={name} tier={tier} photoUrl={photo} size="large" />
      <Button type="button" variant="outline" className="member-button member-button--quiet" onClick={() => setOpen(true)}>
        <Camera aria-hidden="true" />
        <span>{photo ? text.changePicture : text.addPicture}</span>
      </Button>
      <p role="status" className="member-photo__message">{message}</p>
      {open ? (
        <PhotoEditor
          hasPhoto={photo !== null}
          language={language}
          text={text}
          onClose={() => setOpen(false)}
          onSaved={(next) => {
            setPhoto(next);
            setMessage(next ? text.pictureSaved : text.pictureRemoved);
            setOpen(false);
            // The other pages show the picture too.
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
