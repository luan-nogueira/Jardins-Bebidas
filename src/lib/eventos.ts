"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { firebaseConfigurado, getDb } from "./firebase";

/**
 * Nome do evento de cada dia ("Rick Rock", "Evento Gabriel"): é o nome da
 * pasta das mesas daquele dia. Um documento só, { dias: { "2026-12-17": nome } },
 * em /publico (quem vende já pode gravar lá; nome de evento não é segredo).
 */
export type NomesEventos = Record<string, string>;

const CHAVE_LOCAL = "jardins-v1:eventos";
const ref = () => doc(getDb(), "publico", "eventos");

function lerLocal(): NomesEventos {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_LOCAL) ?? "{}") as NomesEventos;
  } catch {
    return {};
  }
}

export function observarEventos(aoMudar: (n: NomesEventos) => void): () => void {
  if (!firebaseConfigurado) {
    aoMudar(lerLocal());
    const ouvir = (e: StorageEvent) => e.key === CHAVE_LOCAL && aoMudar(lerLocal());
    const ouvirAqui = () => aoMudar(lerLocal());
    window.addEventListener("storage", ouvir);
    window.addEventListener("jardins-eventos", ouvirAqui);
    return () => {
      window.removeEventListener("storage", ouvir);
      window.removeEventListener("jardins-eventos", ouvirAqui);
    };
  }
  return onSnapshot(
    ref(),
    (s) => aoMudar(((s.data()?.dias as NomesEventos | undefined) ?? {})),
    () => aoMudar({}),
  );
}

export async function salvarNomeEvento(dia: string, nome: string) {
  const limpo = nome.trim();
  if (!firebaseConfigurado) {
    const atual = lerLocal();
    atual[dia] = limpo;
    localStorage.setItem(CHAVE_LOCAL, JSON.stringify(atual));
    window.dispatchEvent(new Event("jardins-eventos"));
    return;
  }
  await setDoc(ref(), { dias: { [dia]: limpo } }, { merge: true });
}

export function useNomesEventos(): NomesEventos {
  const [nomes, setNomes] = useState<NomesEventos>({});
  useEffect(() => observarEventos(setNomes), []);
  return nomes;
}

const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** "Rick Rock · qua 17/12" ou só "qua 17/12" sem nome. */
export function nomePasta(dia: string, nomes: NomesEventos): string {
  const [a, m, d] = dia.split("-").map(Number);
  const semana = DIAS_SEMANA[new Date(a, m - 1, d).getDay()];
  const data = `${semana} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
  return nomes[dia] ? `${nomes[dia]} · ${data}` : data;
}
