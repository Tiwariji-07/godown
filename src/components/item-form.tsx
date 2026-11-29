"use client";

import { useActionState, useState } from "react";
import { saveItem, type FormState } from "@/app/actions";
import type { Dict } from "@/lib/i18n";

type ItemValues = { id: string; name: string; localNames: string; category: string; rack: string; sortOrder: number; active: boolean; units: string; photoUrl: string | null };

const PHOTO_SIZE = 320;

/** Crops the photo to a square and makes it small, so 100 photos load fast on a weak network. */
async function shrinkPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_SIZE;
  canvas.height = PHOTO_SIZE;
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.8));
  if (blob && blob.type === "image/webp") return blob;
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => (value ? resolve(value) : reject(new Error("photo"))), "image/jpeg", 0.8));
}

export function ItemForm({ item, t, saveLabel, categories }: { item: ItemValues | null; t: Dict["items"]; saveLabel: string; categories: string[] }) {
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(item?.photoUrl ?? null);
  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData) => {
    form.delete("photoFile");
    if (photo) form.set("photo", new File([photo], "photo", { type: photo.type }));
    return saveItem(previous, form);
  }, undefined);

  return (
    <form action={action} className="card form-grid">
      {state?.error && <p className="notice error" role="alert">{state.error}</p>}
      {item && <input type="hidden" name="id" value={item.id} />}
      <div className="form-grid two">
        <label className="field">
          <span>{t.name}</span>
          <input name="name" defaultValue={item?.name} required maxLength={80} />
        </label>
        <label className="field">
          <span>{t.rack}</span>
          <input name="rack" defaultValue={item?.rack} maxLength={20} placeholder="A1" />
        </label>
      </div>
      <label className="field">
        <span>{t.category}</span>
        <input name="category" list="categories" defaultValue={item?.category} maxLength={40} autoComplete="off" />
        <datalist id="categories">
          {categories.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <small>{t.categoryHint}</small>
      </label>
      <label className="field">
        <span>{t.localNames}</span>
        <input name="localNames" defaultValue={item?.localNames} maxLength={200} />
        <small>{t.localNamesHint}</small>
      </label>
      <label className="field">
        <span>{t.units}</span>
        <input name="units" defaultValue={item?.units ?? "packet=1"} required maxLength={200} />
        <small>{t.unitsHint}</small>
      </label>
      <div className="field">
        <span>{t.photo}</span>
        {/* eslint-disable-next-line @next/next/no-img-element -- local preview or our own API. */}
        {preview && <img src={preview} alt="" style={{ borderRadius: 12, height: 120, objectFit: "cover", width: 120 }} />}
        <input
          name="photoFile"
          type="file"
          accept="image/*"
          capture="environment"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            const small = await shrinkPhoto(file);
            setPhoto(small);
            setPreview(URL.createObjectURL(small));
          }}
        />
        <small>{t.photoHint}</small>
        {item?.photoUrl && (
          <label className="check">
            <input type="checkbox" name="removePhoto" /> {t.removePhoto}
          </label>
        )}
      </div>
      <div className="form-grid two">
        <label className="check">
          <input type="checkbox" name="active" defaultChecked={item?.active ?? true} /> {t.active}
        </label>
        <input type="hidden" name="sortOrder" value={item?.sortOrder ?? 0} />
      </div>
      <button className="btn" disabled={pending}>{saveLabel}</button>
    </form>
  );
}
