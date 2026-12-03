import { useState } from "react";

export default function ProfileAvatar({
  name,
  photo,
}: {
  name?: string;
  photo?: string | null;
}) {
  const [failedPhoto, setFailedPhoto] = useState<string>();
  if (photo?.startsWith("data:image/jpeg;base64,") && photo !== failedPhoto)
    return (
      <img
        className="profile-photo"
        src={photo}
        alt=""
        onError={() => setFailedPhoto(photo)}
      />
    );
  return <>{name?.trim().charAt(0) || "D"}</>;
}
