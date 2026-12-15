# Pi image adapter

Use this only in hosts with Pi codemode. Inspect the current host's image input support. For a reference edit pass the actual images from `shot` in the listed order and the refined prompt using the host's supported input format. Paths written into text alone do not transmit the drawings. If the host only accepts text, provide the reference brief and paths for handoff. Use the following text-only example only when the user wants a text-only generation.

First list available image models.

```js
return (await models.getAvailableOfType("image")).map(({ provider, id }) => ({ provider, id }))
```

If empty, return the prompt and finish command as described in SKILL.md. Otherwise use an available, authorized model. Substitute the actual provider, id and absolute prompt path. Use a supported ratio close to the requested crop; the example is for a card. For a 3:1 banner prefer 3:1 if supported. Do not send pixel dimensions as a model size option.

```js
// @options: {"timeout_ms": 300000}
const painter = await models.getModelOfType("image", "PROVIDER", "ID")
const prompt = await tools.read({ path: "/absolute/work/folder/prompt.txt" })
const result = await models.generateImages(painter, {
  input: [{ type: "text", text: prompt }]
}, { aspectRatio: "16:9" })
if (result.stopReason !== "stop") return result.errorMessage || result.stopReason
const art = result.output.find(block => block.type === "image")
if (!art) return "No image returned"
image(art)
```

Use the temporary path reported by `image(art)`. Copy the source file to the work folder, keeping its actual extension, then run the local finisher. Never print base64. If the model rejects the ratio, omit that option and check the crop. Do not treat a tool error or a text response as an image.
