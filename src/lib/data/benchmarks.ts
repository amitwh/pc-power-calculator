import data from '@/data/benchmarks.json';
import type { BenchmarkEntry } from '@/types/workload';
import type { WorkloadId } from '@/types/workload';

export type BenchmarkRow = BenchmarkEntry & { workload: WorkloadId };

const all = (data as { benchmarks: BenchmarkRow[] }).benchmarks;

export function lookupBenchmark(componentId: string, workloadId: WorkloadId): BenchmarkEntry[] {
  return all.filter((b) => b.component_id === componentId && b.workload === workloadId);
}

/** Every published benchmark row, across all components and workloads. */
export function allBenchmarks(): BenchmarkRow[] {
  return all;
}

/** Every published benchmark row for one component, across all workloads. */
export function benchmarksForComponent(componentId: string): BenchmarkRow[] {
  return all.filter((b) => b.component_id === componentId);
}

export function benchmarkDataVersion(): string {
  return (data as { version: string }).version;
}

export function benchmarkLastUpdated(): string {
  return (data as { lastUpdated: string }).lastUpdated;
}