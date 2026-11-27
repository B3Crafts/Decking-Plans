import { useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BigButton } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

type Props = {
  visible: boolean;
  initialName: string;
  canUpdate: boolean;
  onClose: () => void;
  onSave: (name: string, asNew: boolean) => void;
  saving?: boolean;
};

export function SaveBuildSheet({ visible, initialName, canUpdate, onClose, onSave, saving = false }: Props) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState(false);

  const submit = (asNew: boolean) => {
    if (saving) return;
    if (!name.trim()) return setError(true);
    onSave(name.trim(), asNew);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={s.flex}>
        <Pressable style={s.backdrop} onPress={onClose} testID="save-sheet-backdrop" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]} testID="save-build-sheet">
          <View style={s.handle} />
          <Text style={s.title}>{canUpdate ? "Update build" : "Save build"}</Text>
          <Text style={s.label}>Customer name</Text>
          <TextInput
            testID="customer-name-input"
            value={name}
            onChangeText={(v) => {
              setName(v);
              setError(false);
            }}
            placeholder="e.g. Johnson Residence"
            placeholderTextColor={colors.muted}
            style={[s.input, error && s.inputError]}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => submit(!canUpdate)}
            maxLength={60}
          />
          {error && <Text style={s.error} testID="customer-name-error">Enter a customer name.</Text>}
          <View style={s.actions}>
            <View style={s.row}>
              <View style={s.flex1}>
                <BigButton testID="save-build-cancel-button" label="Cancel" variant="dark" onPress={onClose} />
              </View>
              <View style={s.flex1}>
                <BigButton testID="save-build-confirm-button" label={saving ? "Saving…" : canUpdate ? "Update" : "Save"} onPress={() => submit(false)} />
              </View>
            </View>
            {canUpdate && <BigButton testID="save-build-as-new-button" label="Save as new" variant="dark" onPress={() => submit(true)} />}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...({ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const), backgroundColor: "rgba(0,0,0,0.3)" },
  sheet: { backgroundColor: c.surfaceSecondary, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingTop: 12 },
  handle: { alignSelf: "center", width: 36, height: 5, borderRadius: 3, backgroundColor: c.borderStrong, marginBottom: 12 },
  title: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  label: { fontFamily: fonts.textBold, fontSize: 14, color: c.onSurface, marginTop: 16, marginBottom: 8 },
  input: { borderRadius: 12, backgroundColor: c.surfaceTertiary, color: c.onSurface, fontFamily: fonts.text, fontSize: 16, paddingHorizontal: 14, minHeight: 48 },
  inputError: { backgroundColor: c.errorSoft },
  error: { fontFamily: fonts.textBold, fontSize: 13, color: c.error, marginTop: 8 },
  actions: { gap: 8, marginTop: 16 },
  row: { flexDirection: "row", gap: 8 },
  flex1: { flex: 1 },
}));
