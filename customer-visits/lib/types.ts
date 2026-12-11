export const STAGES = ["初步接触", "需求确认", "方案报价", "商务谈判", "赢单", "输单"] as const;
export type Stage = (typeof STAGES)[number];
export const OPEN_STAGES: readonly Stage[] = ["初步接触", "需求确认", "方案报价", "商务谈判"];

export const STAGE_COLORS: Record<Stage, string> = {
  初步接触: "#94a3b8",
  需求确认: "#38bdf8",
  方案报价: "#6366f1",
  商务谈判: "#f59e0b",
  赢单: "#10b981",
  输单: "#f43f5e",
};

export interface Visit {
  id: string;
  customer: string;
  contact: string;
  visitAt: string;
  location: string;
  purpose: string;
  keyPoints: string;
  needs: string;
  conclusion: string;
  nextActions: string;
  followUpDate: string;
  followUpDone: boolean;
  stage: Stage;
  amount: number;
  tags: string[];
  isSample: boolean;
  createdByName: string;
  canEdit: boolean;
  updatedAt: string;
}

export type VisitInput = Omit<Visit, "id" | "isSample" | "createdByName" | "canEdit" | "updatedAt">;

export const emptyInput = (now: Date = new Date()): VisitInput => {
  const p = (n: number) => String(n).padStart(2, "0");
  return {
    customer: "",
    contact: "",
    visitAt: `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}T${p(now.getHours())}:${p(
      now.getMinutes(),
    )}`,
    location: "",
    purpose: "",
    keyPoints: "",
    needs: "",
    conclusion: "",
    nextActions: "",
    followUpDate: "",
    followUpDone: false,
    stage: "初步接触",
    amount: 0,
    tags: [],
  };
};

export interface Contact {
  id: string;
  company: string;
  name: string;
  title: string;
  department: string;
  phone: string;
  email: string;
  wechat: string;
  notes: string;
  createdByName: string;
  canEdit: boolean;
  updatedAt: string;
}

export type ContactInput = Omit<Contact, "id" | "createdByName" | "canEdit" | "updatedAt">;

export const emptyContactInput = (company = ""): ContactInput => ({
  company,
  name: "",
  title: "",
  department: "",
  phone: "",
  email: "",
  wechat: "",
  notes: "",
});

