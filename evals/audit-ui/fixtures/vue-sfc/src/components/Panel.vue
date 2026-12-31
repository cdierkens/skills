<script setup lang="ts">
import { Panel as LocalPanel } from "@app/ui";
import { ref as stateRef } from "vue";
interface Props { open?: boolean; footerProps?: unknown }
const props = withDefaults(defineProps<Props>(), { open: false });
const runtime = defineProps({ loading: { type: Boolean }, title: String });
const arr = defineProps(["className", "headerProps"]);
const inline = defineProps<{ dense?: boolean }>();
defineProps<UnknownProps>();
export const thing = value as Thing;
export { a as b };
const ok = value as const;
</script>
<template>
  <div>Panel</div>
</template>
