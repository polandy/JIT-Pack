<script setup lang="ts">
/**
 * The card a trip list's rows live in, on the page's 16 px gutter (design
 * concept, section 2): the plane is `.jp-card`'s, this places it and says how
 * a row sits in it. One component, so M6, M25 and M27 cannot drift apart.
 */
</script>

<template>
  <div class="list-card jp-card">
    <slot />
  </div>
</template>

<style scoped>
.list-card {
  margin-inline: 16px;
}

/* The insert mark (`dragToGroup.css`) is laid over a row's edge, and on the
   first and the last row that edge is the card's. */
.list-card:has([data-drop-gap]) {
  overflow: visible;
}

/* The card's own edge closes the list; a row's rule there would double it. */
.list-card :deep(ion-item:last-child) {
  --inner-border-width: 0;
}

/* The grip keeps its 44 px; the room the card takes comes off the gap after it. */
.list-card :deep(.drag-grip) {
  margin-inline-end: 8px;
}
</style>
