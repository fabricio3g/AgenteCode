/**
 * Local GGUF model descriptions shared by main (`model-manager.ts`, which reads
 * them) and the renderer (`types/bridge.ts`, which shows them).
 */

export type GgufMeta = {
  architecture: string;
  context_length: number;
  context_length_source?: string;
  parameter_count: number;
  block_count: number;
  size_label: string;
  quantization: string;
  head_count: number;
  head_count_kv: number;
  /** Layers with a KV cache; fewer than block_count on hybrid models. */
  kv_layer_count?: number;
  /** Non-zero only on MoE architectures. */
  expert_count?: number;
  embedding_length: number;
  file_size_bytes: number;
  quantization_name: string;
  chat_template_uses_tools: boolean;
  chat_template_supports_thinking?: boolean;
  /** Where the effective template came from: gguf, sidecar, builtin, none. */
  chat_template_source?: string;
  /** Family id when a built-in fallback was applied. */
  chat_template_family?: string | null;
  has_mtp_layers?: boolean;
  is_mmproj?: boolean;
};

export type LocalModel = {
  id: string;
  name: string;
  path: string;
  size_gb: number;
  modified: number;
  architecture?: string;
  parameter_count?: number;
  size_label?: string;
  quantization_name?: string;
  context_length?: number;
  block_count?: number;
  chat_template_uses_tools?: boolean;
};

/** One entry of the model index cache. */
export type CachedModelMeta = {
  id: string;
  name: string;
  path: string;
  size_gb: number;
  modified_time: number;
  architecture?: string;
  context_length?: number;
  parameter_count?: number;
  size_label?: string;
  quantization_name?: string;
  block_count?: number;
  head_count?: number;
  embedding_length?: number;
  chat_template_uses_tools?: boolean;
  indexed_at: number;
  cache_key: string;
};
