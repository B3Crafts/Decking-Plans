import { Modal, Pressable, Text, View } from "react-native";

import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

type Props = { visible: boolean; saving: boolean; onSave: () => void; onDiscard: () => void; onCancel: () => void };

// Asked before leaving a saved build that has edits which haven't been saved yet.
export function UnsavedDialog({ visible, saving, onSave, onDiscard, onCancel }: Props) {
  const s = useStyles();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={s.backdrop}>
        <View style={s.card} testID="unsaved-dialog">
          <Text style={s.title}>Save your changes?</Text>
          <Text style={s.body}>This build has edits that haven&apos;t been saved. Leaving now will lose them.</Text>
          <Pressable testID="unsaved-save-button" disabled={saving} onPress={onSave} style={({ pressed }) => [s.btn, s.btnSave, pressed && s.pressed]}>
            <Text style={[s.btnText, s.btnSaveText]}>{saving ? "Saving…" : "Save and leave"}</Text>
          </Pressable>
          <Pressable testID="unsaved-discard-button" disabled={saving} onPress={onDiscard} style={({ pressed }) => [s.btn, s.btnDiscard, pressed && s.pressed]}>
            <Text style={[s.btnText, s.btnDiscardText]}>Leave without saving</Text>
          </Pressable>
          <Pressable testID="unsaved-cancel-button" disabled={saving} onPress={onCancel} style={({ pressed }) => [s.btn, pressed && s.pressed]}>
            <Text style={s.btnText}>Keep editing</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center", padding: 24 },
  card: { width: "100%", maxWidth: 380, borderRadius: 20, backgroundColor: c.surface, padding: 20, gap: 10 },
  title: { fontFamily: fonts.display, fontSize: 22, fontWeight: "900", color: c.onSurface },
  body: { fontFamily: fonts.text, fontSize: 15, lineHeight: 21, color: c.onSurface, marginBottom: 6 },
  btn: { minHeight: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceSecondary },
  btnSave: { backgroundColor: c.waveMid },
  btnDiscard: { backgroundColor: c.errorSoft },
  btnText: { fontFamily: fonts.textBold, fontSize: 16, color: c.onSurface },
  btnSaveText: { color: c.onWave },
  btnDiscardText: { color: c.error },
  pressed: { opacity: 0.7 },
}));
