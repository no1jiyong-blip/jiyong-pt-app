import { supabase } from "@/lib/supabase";

const BUCKET = "member-status-images";

/** 1600px로 축소 + JPEG 압축 — InBodyPhotoCapture와 동일한 방식으로 업로드 용량을 줄인다 */
function resizeImage(file: File | Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const maxDim = 1600;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      URL.revokeObjectURL(url);
      if (!ctx) { reject(new Error("이미지를 처리할 수 없습니다")); return; }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob((blob) => {
        if (blob) resolve(blob); else reject(new Error("이미지 변환에 실패했습니다"));
      }, "image/jpeg", 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("이미지를 불러올 수 없습니다")); };
    img.src = url;
  });
}

/** member-status-images 버킷(비공개, 트레이너 전용)에 업로드하고 저장 경로를 반환 */
export async function uploadMemberStatusImage(
  memberId: string,
  file: File
): Promise<{ path: string } | { error: string }> {
  try {
    const resized = await resizeImage(file);
    const rand = Math.random().toString(36).slice(2, 8);
    const path = `${memberId}/${Date.now()}-${rand}.jpg`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, resized, {
      contentType: "image/jpeg",
      upsert: false,
    });
    if (error) return { error: error.message };
    return { path };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "업로드에 실패했습니다" };
  }
}

/** 비공개 버킷이므로 썸네일/확대 보기에는 임시 서명 URL이 필요하다 */
export async function getMemberStatusImageUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 30);
  if (error || !data) return null;
  return data.signedUrl;
}

export async function deleteMemberStatusImage(path: string): Promise<{ error?: string }> {
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) return { error: error.message };
  return {};
}
