package ai.dungsil.otd.gradle;

import static java.nio.charset.StandardCharsets.UTF_8;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import javax.inject.Inject;
import org.gradle.api.DefaultTask;
import org.gradle.api.GradleException;
import org.gradle.api.file.ConfigurableFileCollection;
import org.gradle.api.file.DirectoryProperty;
import org.gradle.api.file.RegularFileProperty;
import org.gradle.api.provider.ListProperty;
import org.gradle.api.provider.Property;
import org.gradle.api.tasks.Input;
import org.gradle.api.tasks.InputFile;
import org.gradle.api.tasks.InputFiles;
import org.gradle.api.tasks.Internal;
import org.gradle.api.tasks.OutputFile;
import org.gradle.api.tasks.OutputFiles;
import org.gradle.api.tasks.PathSensitive;
import org.gradle.api.tasks.PathSensitivity;
import org.gradle.api.tasks.TaskAction;
import org.gradle.process.ExecOperations;
import org.gradle.work.DisableCachingByDefault;

/** OpenAPI 입력을 XLSX 명세서로 변환하는 태스크 */
@DisableCachingByDefault(because = "OTD embeds creation metadata in generated workbooks")
public abstract class GenerateApiDocumentTask extends DefaultTask {
    private final ExecOperations execOperations;

    /** 변환 태스크 생성
     * @param execOperations Gradle 프로세스 실행 서비스 */
    @Inject
    public GenerateApiDocumentTask(ExecOperations execOperations) {
        this.execOperations = execOperations;
        getOutputs().upToDateWhen(ignored -> openApiInputsHaveNoReferences());
    }

    /** {@return 변환할 OpenAPI JSON 또는 YAML 파일 모음} */
    @InputFiles @PathSensitive(PathSensitivity.RELATIVE)
    public abstract ConfigurableFileCollection getOpenApiFiles();

    /** {@return XLSX 문서 출력 디렉터리} */
    @Internal public abstract DirectoryProperty getOutputDirectory();

    /** {@return 단일 입력의 선택적 XLSX 출력 파일명} */
    @Internal public abstract Property<String> getOutputFileName();

    /** {@return 변환에 사용할 OTD 실행 파일} */
    @InputFile @PathSensitive(PathSensitivity.NONE)
    public abstract RegularFileProperty getOtdExecutable();

    /** {@return 실행 파일 경로 뒤에 삽입할 인수} */
    @Input public abstract ListProperty<String> getExecutableArgs();

    /** {@return 입력별 중복과 경로를 검증한 XLSX 파일 집합} */
    @OutputFiles
    public Set<File> getGeneratedDocuments() {
        return createConversionPlan().values().stream().map(Path::toFile).collect(Collectors.toUnmodifiableSet());
    }

    /** {@return 이전 실행에서 생성한 문서 목록} */
    @OutputFile
    public File getOutputManifest() {
        return getOutputDirectory().file(".openapi-to-document.outputs").get().getAsFile();
    }

    /** 기존 출력을 제거한 후 입력마다 새 문서가 생성되었는지 검증한다. */
    @TaskAction
    public void generate() {
        Map<Path, Path> plan = createConversionPlan();
        if (plan.isEmpty()) {
            throw new GradleException("No OpenAPI files were configured. Apply org.springdoc.openapi-gradle-plugin "
                    + "or add files to openApiDocument.openApiFiles.");
        }
        Path executable = getOtdExecutable().get().getAsFile().toPath().toAbsolutePath().normalize();
        if (!Files.isRegularFile(executable)) throw new GradleException("OTD executable is not a file: " + executable);
        Path manifest = getOutputManifest().toPath().toAbsolutePath().normalize();
        Set<Path> protectedFiles = new HashSet<>(plan.keySet());
        protectedFiles.add(executable);
        Set<Path> outputs = Set.copyOf(plan.values());
        if (protectedFiles.contains(manifest) || outputs.contains(executable)) {
            throw new GradleException("Generated files must not replace inputs or the OTD executable");
        }
        for (Path input : plan.keySet()) {
            if (!Files.isRegularFile(input)) throw new GradleException("OpenAPI input is not a file: " + input);
        }
        try {
            Files.createDirectories(manifest.getParent());
            removeObsolete(manifest, outputs, protectedFiles);
            for (var entry : plan.entrySet()) {
                Path output = entry.getValue();
                Files.deleteIfExists(output);
                getLogger().lifecycle("Generating API document {}", output);
                execOperations.exec(spec -> {
                    spec.executable(executable.toString());
                    spec.args(getExecutableArgs().get());
                    spec.args(entry.getKey().toString(), "--output", output.toString(), "--force");
                });
                if (!Files.isRegularFile(output) || Files.size(output) == 0) {
                    throw new GradleException("OTD did not create the expected document: " + output);
                }
            }
            writeManifest(manifest, outputs);
        } catch (IOException error) {
            throw new GradleException("Unable to generate documents in " + manifest.getParent(), error);
        }
    }

    private boolean openApiInputsHaveNoReferences() {
        try {
            for (File input : getOpenApiFiles()) {
                if (Files.readString(input.toPath()).contains("$ref")) return false;
            }
            return true;
        } catch (IOException error) {
            return false;
        }
    }

    // 전체 목록을 검증하기 전에는 이전 문서를 하나도 삭제하지 않는다.
    private static void removeObsolete(Path manifest, Set<Path> outputs, Set<Path> protectedFiles) throws IOException {
        if (!Files.isRegularFile(manifest)) return;
        Set<Path> obsolete = new HashSet<>();
        try {
            for (String encoded : Files.readAllLines(manifest)) {
                String name = new String(Base64.getUrlDecoder().decode(encoded), UTF_8);
                if (!encode(name).equals(encoded) || !normalizeOutputName(name).equals(name)) {
                    throw new GradleException("Invalid generated document manifest entry: " + name);
                }
                Path previous = manifest.resolveSibling(name);
                if (protectedFiles.contains(previous) || Files.isDirectory(previous)) {
                    throw new GradleException("Invalid generated document manifest entry: " + name);
                }
                if (!outputs.contains(previous)) obsolete.add(previous);
            }
        } catch (IllegalArgumentException error) {
            throw new GradleException("Invalid generated document manifest: " + manifest, error);
        }
        for (Path path : obsolete) Files.deleteIfExists(path);
    }

    private static String encode(String name) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(name.getBytes(UTF_8));
    }

    private static void writeManifest(Path manifest, Set<Path> outputs) throws IOException {
        List<String> entries = outputs.stream().map(path -> path.getFileName().toString())
                .sorted().map(GenerateApiDocumentTask::encode).toList();
        Path temporary = Files.createTempFile(manifest.getParent(), ".otd-", ".tmp");
        try {
            Files.write(temporary, entries);
            AtomicFiles.replace(temporary, manifest);
        } finally {
            Files.deleteIfExists(temporary);
        }
    }

    private Map<Path, Path> createConversionPlan() {
        List<Path> inputs = getOpenApiFiles().getFiles().stream()
                .map(file -> file.toPath().toAbsolutePath().normalize()).distinct()
                .sorted(Comparator.comparing(Path::toString)).toList();
        String custom = getOutputFileName().getOrNull();
        if (custom != null && inputs.size() > 1) {
            throw new GradleException("openApiDocument.outputFileName can only be used with one OpenAPI file");
        }
        Path directory = getOutputDirectory().get().getAsFile().toPath().toAbsolutePath().normalize();
        Map<Path, Path> plan = new LinkedHashMap<>();
        Map<String, Path> destinations = new HashMap<>();
        Set<Path> sources = Set.copyOf(inputs);
        for (Path input : inputs) {
            String file = input.getFileName().toString();
            int dot = file.lastIndexOf('.');
            String stem = dot > 0 ? file.substring(0, dot) : file;
            String name = normalizeOutputName(custom == null ? stem : custom);
            Path output = directory.resolve(name);
            if (sources.contains(output)) throw new GradleException("Output would replace an OpenAPI input: " + output);
            Path previous = destinations.putIfAbsent(name.toLowerCase(Locale.ROOT), input);
            if (previous != null) {
                throw new GradleException("OpenAPI inputs produce the same output document '" + name
                        + "': " + previous + " and " + input);
            }
            plan.put(input, output);
        }
        return plan;
    }

    private static String normalizeOutputName(String value) {
        String name = value.trim();
        if (name.isEmpty()) throw new GradleException("openApiDocument.outputFileName must not be blank");
        try {
            Path path = Path.of(name);
            if (path.getRoot() != null || !path.getFileName().toString().equals(name)
                    || name.contains("/") || name.contains("\\") || name.contains(":")
                    || name.equals(".") || name.equals("..")) {
                throw new GradleException("openApiDocument.outputFileName must be a file name, not a path: " + value);
            }
        } catch (InvalidPathException error) {
            throw new GradleException("Invalid openApiDocument.outputFileName: " + value, error);
        }
        return name.toLowerCase(Locale.ROOT).endsWith(".xlsx") ? name : name + ".xlsx";
    }
}
