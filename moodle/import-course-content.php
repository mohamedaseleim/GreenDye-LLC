<?php
// Adds the GreenDye course content in moodle/course-content/*.json to the
// course shells on learning.greendye.org (created earlier by shortname,
// e.g. GD-QISO).
//
// For each course it sets the name (English | Arabic) and the overview, the
// four module sections (name and summary) and one lesson page per module.
// English, Arabic (right to left) and French appear one after another.
// Running it again updates the same items instead of adding new ones.
//
// Usage, from the server:
//   php -d disable_functions= moodle/import-course-content.php           (courses stay hidden)
//   php -d disable_functions= moodle/import-course-content.php --show    (also makes them visible)
define('CLI_SCRIPT', true);

$moodleconfig = getenv('MOODLE_CONFIG') ?: '/home/green/web/learning.greendye.org/public_html/config.php';
require($moodleconfig);
require_once($CFG->dirroot . '/course/lib.php');
require_once($CFG->dirroot . '/course/modlib.php');
require_once($CFG->libdir . '/clilib.php');
require_once($CFG->libdir . '/filelib.php');
require_once($CFG->libdir . '/resourcelib.php');

list($options, $unrecognised) = cli_get_params(['show' => false, 'help' => false], ['h' => 'help']);
if ($options['help'] || $unrecognised) {
    echo "Usage: php -d disable_functions= import-course-content.php [--show]\n";
    exit($unrecognised ? 1 : 0);
}

\core\session\manager::set_user(get_admin());

$languages = ['en' => 'ltr', 'ar' => 'rtl', 'fr' => 'ltr'];

// The three languages one after another; $separator goes between them.
$threelanguages = function(array $text, string $separator = '') use ($languages): string {
    $parts = [];
    foreach ($languages as $lang => $dir) {
        if (!empty($text[$lang])) {
            $parts[] = '<div lang="' . $lang . '" dir="' . $dir . '">' . $text[$lang] . '</div>';
        }
    }
    return implode($separator, $parts);
};

// "English | Arabic" for names and titles (plain text, no HTML). The Arabic
// part is wrapped in Unicode right-to-left isolate marks (U+2067 ... U+2069)
// so numbers, colons and Latin terms such as "ISO 9001" keep their order
// when the line is shown left to right.
$twonames = function(array $text): string {
    $en = trim($text['en'] ?? '');
    $ar = trim($text['ar'] ?? '');
    if ($ar !== '') {
        $ar = "\u{2067}" . core_text::substr($ar, 0, 240 - core_text::strlen($en)) . "\u{2069}";
    }
    return trim($en . ($ar === '' ? '' : ' | ' . $ar));
};

$files = glob(__DIR__ . '/course-content/*.json');
sort($files);
if (!$files) {
    cli_error('No course files found in ' . __DIR__ . '/course-content');
}

$pagemoduleid = $DB->get_field('modules', 'id', ['name' => 'page'], MUST_EXIST);
$done = 0;

foreach ($files as $file) {
    $data = json_decode(file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
    $course = $DB->get_record('course', ['shortname' => $data['shortname']]);
    if (!$course) {
        echo "Missing course {$data['shortname']} (" . basename($file) . "), skipped\n";
        continue;
    }

    $update = (object)[
        'id' => $course->id,
        'fullname' => $twonames($data['fullname']),
        'summary' => $threelanguages($data['summary'], '<hr>'),
        'summaryformat' => FORMAT_HTML,
    ];
    if ($options['show']) {
        $update->visible = 1;
    }
    update_course($update);

    $modules = $data['modules'];
    course_create_sections_if_missing($course->id, range(0, count($modules)));

    foreach ($modules as $index => $module) {
        $sectionnumber = $index + 1;
        $section = $DB->get_record('course_sections',
            ['course' => $course->id, 'section' => $sectionnumber], '*', MUST_EXIST);
        course_update_section($course, $section, [
            'name' => $twonames($module['name']),
            'summary' => $threelanguages($module['summary']),
            'summaryformat' => FORMAT_HTML,
        ]);

        $idnumber = strtolower($data['shortname']) . '-module-' . $sectionnumber;
        $pagename = $twonames($module['page']['title']);
        $content = $threelanguages($module['page']['content'], '<hr>');
        $cm = $DB->get_record('course_modules', ['course' => $course->id, 'idnumber' => $idnumber]);

        if ($cm) {
            $page = $DB->get_record('page', ['id' => $cm->instance], '*', MUST_EXIST);
            $DB->update_record('page', (object)[
                'id' => $page->id,
                'name' => $pagename,
                'content' => $content,
                'contentformat' => FORMAT_HTML,
                'revision' => $page->revision + 1,
                'timemodified' => time(),
            ]);
            echo "  updated page {$idnumber}\n";
        } else {
            create_module((object)[
                'modulename' => 'page',
                'module' => $pagemoduleid,
                'course' => $course->id,
                'section' => $sectionnumber,
                'visible' => 1,
                'name' => $pagename,
                'introeditor' => ['text' => '', 'format' => FORMAT_HTML, 'itemid' => file_get_unused_draft_itemid()],
                'content' => $content,
                'contentformat' => FORMAT_HTML,
                'display' => RESOURCELIB_DISPLAY_OPEN,
                'printintro' => 0,
                'printlastmodified' => 1,
                'cmidnumber' => $idnumber,
            ]);
            echo "  added page {$idnumber}\n";
        }
    }

    rebuild_course_cache($course->id, true);
    $state = $options['show'] ? 'visible' : ($course->visible ? 'visible' : 'hidden');
    echo "Course {$data['shortname']}: " . count($modules) . " modules ({$state})\n";
    $done++;
}

echo "Done: {$done} courses updated.\n";
