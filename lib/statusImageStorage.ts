import { supabase } from "@/lib/supabase";

const BUCKET = "member-status-images";

// Storage 호출 실패는 원인이 서로 전혀 다른데 화면엔 같은 "업로드 실패"로만
// 보여서 구분이 안 된다 — 버킷 자체가 없는 경우(supabase/schema.sql의
// storage.buckets insert가 아직 실행 안 됨)와 RLS 정책이 막은 경우(트레이너
// role이 아니거나 rls-policies.sql 미실행)는 해결 방법이 다르므로, 콘솔에는
// 항상 원인을 구분해 남겨 개발자/관리자가 바로 조치할 수 있게 한다
function classifyStorageError(message: string): string {
  if (/bucket not found/i.test(message)) {
    return "버킷 없음 — Supabase 대시보드 SQL Editor에서 supabase/schema.sql을 다시 실행해 'member-status-images' 버킷을 생성하세요";
  }
  if (/row-level security|permission denied|unauthorized/i.test(message)) {
    return "권한 거부 — supabase/rls-policies.sql의 storage.objects 정책(10번 항목)이 적용됐는지, 로그인 계정이 트레이너 role인지 확인하세요";
  }
  return "원인 미상 — 아래 원본 에러 참고";
}

function logStorageFailure(op: string, error: { message: string; name?: string; status?: number | string; statusCode?: number | string }, context: Record<string, unknown>) {
  console.error(
    `[statusImageStorage] ${op} 실패 — ${classifyStorageError(error.message)}`,
    { bucket: BUCKET, ...context, name: error.name, status: error.status ?? error.statusCode, message: error.message }
  );
}

/** 1600px로 축소 + JPEG 압축 — InBodyPhotoCapture와 동일한 방식으로 업로드 용량을 줄인다.
    iPhone 앨범에서 고른 HEIC/HEIF 파일은 file.type이 비어 있거나(사파리가 아예 안 채우는
    경우가 있음) "image/heic"로만 오는 경우가 있어, image/* 접두사 검사를 느슨하게 둔다.
    디코딩이 아예 끝나지 않는(일부 구형 브라우저의 HEIC 비지원) 경우를 대비해 타임아웃도 둔다 */
function resizeImage(file: File | Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const type = "type" in file ? file.type : "";
    if (type && !type.startsWith("image/")) {
      reject(new Error("이미지 파일만 첨부할 수 있습니다"));
      return;
    }

    const img = new Image();
    const url = URL.createObjectURL(file);
    let settled = false;

    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      reject(new Error("이미지를 불러오는 데 시간이 너무 오래 걸립니다. 다른 사진으로 다시 시도해 주세요."));
    }, 15000);

    img.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);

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
        if (blob) resolve(blob);
        else reject(new Error("이미지 변환에 실패했습니다. 다른 사진으로 다시 시도해 주세요."));
      }, "image/jpeg", 0.85);
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      URL.revokeObjectURL(url);
      reject(new Error("이미지를 불러올 수 없습니다. 아이폰 설정 > 카메라 > 포맷을 '높은 호환성'으로 바꾸면 해결될 수 있습니다."));
    };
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
    if (error) {
      logStorageFailure("upload", error, { memberId, path });
      return { error: error.message };
    }
    return { path };
  } catch (e) {
    console.error("[statusImageStorage] upload 실패 — 이미지 처리 중 예외", { memberId, error: e });
    return { error: e instanceof Error ? e.message : "업로드에 실패했습니다" };
  }
}

/** 비공개 버킷이므로 썸네일/확대 보기에는 임시 서명 URL이 필요하다 */
export async function getMemberStatusImageUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 30);
  if (error || !data) {
    if (error) logStorageFailure("signedUrl", error, { path });
    return null;
  }
  return data.signedUrl;
}

export async function deleteMemberStatusImage(path: string): Promise<{ error?: string }> {
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) {
    logStorageFailure("delete", error, { path });
    return { error: error.message };
  }
  return {};
}
