/** Original, scripted first practice. No live tutor or warehouse is required. */
export const dbtLesson = {
  model: 'fuel_transfers',
  column: 'transfer_id',
  starter: '# Describe the fuel-transfer model\n\nversion: 2\n\nmodels:\n  - name: \n',
  opening:
    'Let’s start small.\n\nCreate a schema.yml file for our fuel-transfer model. Add its name and describe what it contains.',
  next: 'That reads well. The model now has a name and a description.\n\nLet’s document one column: transfer_id. Add it under columns, with a description of the transfer identifier.',
  complete:
    'All set. You’ve documented the model and its transfer identifier.\n\nThis YAML describes the data; the SQL model is what transforms it. We’ll leave the next practice for another watch.',
  hints: [
    'Under models, use a list item with name: fuel_transfers. Put description: at the same indentation as name. Describe transfers between the ship’s fuel tanks in your own words.',
    'Inside the model, add columns: and a list item with name: transfer_id. Give that column its own description. Use spaces for indentation.',
  ],
} as const;
