import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { db } from "./firebase";
import type { NoticeAnalysis } from "./notice-analysis";
import type { NoticeCategory } from "./notice";

export interface SavedNotice {
  id: string;
  uid: string;
  title: string;
  category: NoticeCategory;
  analysis: NoticeAnalysis;
  completedTaskIds: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  schemaVersion: number;
}

interface SaveNoticeInput {
  uid: string;
  title: string;
  category: NoticeCategory;
  analysis: NoticeAnalysis;
  completedTaskIds: string[];
}

function removeUndefinedValues<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function mapSavedNotice(
  snapshot: QueryDocumentSnapshot<DocumentData>,
): SavedNotice {
  const data = snapshot.data();

  return {
    id: snapshot.id,
    uid: String(data.uid),
    title: String(data.title),
    category: data.category as NoticeCategory,
    analysis: data.analysis as NoticeAnalysis,
    completedTaskIds: Array.isArray(data.completedTaskIds)
      ? data.completedTaskIds.map(String)
      : [],
    createdAt:
      data.createdAt instanceof Timestamp ? data.createdAt : undefined,
    updatedAt:
      data.updatedAt instanceof Timestamp ? data.updatedAt : undefined,
    schemaVersion: Number(data.schemaVersion ?? 1),
  };
}

export async function saveNotice(
  input: SaveNoticeInput,
): Promise<string> {
  const noticeReference = await addDoc(collection(db, "notices"), {
    uid: input.uid,
    title: input.title,
    category: input.category,
    analysis: removeUndefinedValues(input.analysis),
    completedTaskIds: input.completedTaskIds,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
  });

  return noticeReference.id;
}

export async function loadSavedNotices(
  uid: string,
): Promise<SavedNotice[]> {
  const noticesQuery = query(
    collection(db, "notices"),
    where("uid", "==", uid),
  );

  const result = await getDocs(noticesQuery);

  return result.docs
    .map(mapSavedNotice)
    .sort((first, second) => {
      const firstTime = first.createdAt?.toMillis() ?? 0;
      const secondTime = second.createdAt?.toMillis() ?? 0;

      return secondTime - firstTime;
    });
}

export async function updateSavedNoticeChecklist(
  noticeId: string,
  completedTaskIds: string[],
): Promise<void> {
  await updateDoc(doc(db, "notices", noticeId), {
    completedTaskIds,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteSavedNotice(
  noticeId: string,
): Promise<void> {
  await deleteDoc(doc(db, "notices", noticeId));
}